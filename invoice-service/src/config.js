import 'dotenv/config';

function required(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`❌ Missing environment variable ${name} (run "npm run setup" in the project root)`);
    process.exit(1);
  }
  return value;
}

export const config = {
  serviceName: 'invoice-service',
  port: Number(process.env.PORT || 4003),
  dbName: 'tickr_invoice',
  mongoUri: required('MONGO_URI'),
  rabbitUrl: process.env.RABBITMQ_URL || '',
  gatewaySecret: required('GATEWAY_SECRET'),
  internalKey: required('INTERNAL_API_KEY'),
  logLevel: process.env.LOG_LEVEL || 'info',
  coreUrl: process.env.CORE_URL || 'http://localhost:4002',
  authUrl: process.env.AUTH_URL || 'http://localhost:4001',
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || 'http://localhost:4000').replace(/\/$/, ''),
  redisUrl: process.env.REDIS_URL || '',
  kafkaBrokers: (process.env.KAFKA_BROKERS || '').split(',').map((b) => b.trim()).filter(Boolean),
  overdueCron: process.env.OVERDUE_CRON || '0 9 * * *',
};
