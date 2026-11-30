// Common Express setup used by every service: security headers, JSON body,
// request ids, structured logs, /health, 404 + error handler, startup.
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { config } from '../config.js';
import { logger } from './logger.js';
import { connectDb, dbStatus } from './db.js';
import { connectRabbit, rabbitStatus } from './rabbit.js';
import { connectKafka, kafkaStatus } from './kafka.js';
import { connectRedis, redisStatus } from './cache.js';
import { requestId, notFound, errorHandler } from './middleware.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: false }));
  // Which copy answered? (set INSTANCE_NAME when running several replicas,
  // e.g. core-1 / core-2 behind the nginx load balancer)
  const instance = process.env.INSTANCE_NAME || config.serviceName;
  app.use((req, res, next) => {
    res.setHeader('x-served-by', instance);
    next();
  });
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
    res.json({ status: 'ok', service: config.serviceName, instance, db: dbStatus(), rabbit: rabbitStatus(), kafka: kafkaStatus(), redis: redisStatus() });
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
  connectKafka(); // optional, also retries in the background
  connectRedis(); // optional dashboard cache
  if (afterConnect) await afterConnect();
  app.listen(config.port, () => logger.info(`${config.serviceName} listening on :${config.port}`));
}
