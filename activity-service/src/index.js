// Activity service (:4005) - builds each user's activity feed from the Kafka
// event log (topic `tickr.activity`). It never talks to RabbitMQ: it only
// reads the stream, which is the point of Kafka - new consumers can be added
// without changing the services that publish.
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { z } from 'zod';
import { config } from './config.js';
import { logger } from './lib/logger.js';
import { connectDb, dbStatus } from './lib/db.js';
import { requestId, requireUser, validate, notFound, errorHandler } from './lib/middleware.js';
import { Activity } from './models/Activity.js';
import { startConsumer, kafkaStatus } from './consumer.js';

const instance = process.env.INSTANCE_NAME || config.serviceName;
const app = express();
app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use((req, res, next) => {
  res.setHeader('x-served-by', instance);
  next();
});
app.use(express.json());
app.use(requestId);
app.use(pinoHttp({ logger, genReqId: (req) => req.id, autoLogging: { ignore: (req) => req.url === '/health' } }));

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: config.serviceName, instance, db: dbStatus(), kafka: kafkaStatus() });
});

// GET /activity?limit=15 -> newest first
const listSchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(15) });
app.get('/activity', requireUser, validate(listSchema, 'query'), async (req, res) => {
  const items = await Activity.find({ userId: req.userId }, { data: 0 })
    .sort({ occurredAt: -1 })
    .limit(req.valid.query.limit)
    .lean();
  res.json(items);
});

app.use(notFound);
app.use(errorHandler);

try {
  await connectDb();
} catch (err) {
  logger.fatal({ err: err.message }, 'Could not connect to MongoDB - check MONGO_URI');
  process.exit(1);
}
startConsumer(); // retries in the background until Kafka is reachable
app.listen(config.port, () => logger.info(`${config.serviceName} listening on :${config.port}`));
