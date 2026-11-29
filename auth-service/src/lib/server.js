// Common Express setup used by every service: security headers, JSON body,
// request ids, structured logs, /health, 404 + error handler, startup.
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { config } from '../config.js';
import { logger } from './logger.js';
import { connectDb, dbStatus } from './db.js';
import { connectRabbit, rabbitStatus } from './rabbit.js';
import { requestId, notFound, errorHandler } from './middleware.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(express.json({ limit: '1mb' }));
  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => req.id,
      autoLogging: { ignore: (req) => req.url === '/health' },
    }),
  );

  app.get('/health', (req, res) => {
    res.json({ status: 'ok', service: config.serviceName, db: dbStatus(), rabbit: rabbitStatus() });
  });
  return app;
}

export function finishApp(app) {
  app.use(notFound);
  app.use(errorHandler);
}

export async function startServer(app, { afterConnect } = {}) {
  try {
    await connectDb();
  } catch (err) {
    logger.fatal({ err: err.message }, 'Could not connect to MongoDB - check MONGO_URI');
    process.exit(1);
  }
  connectRabbit(); // not awaited: retries in the background
  if (afterConnect) await afterConnect();
  app.listen(config.port, () => logger.info(`${config.serviceName} listening on :${config.port}`));
}
