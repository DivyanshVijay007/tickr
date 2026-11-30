import 'dotenv/config';

function required(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`❌ Missing environment variable ${name}`);
    process.exit(1);
  }
  return value;
}

export const config = {
  serviceName: 'activity-service',
  port: Number(process.env.PORT || 4005),
  dbName: 'tickr_activity',
  mongoUri: required('MONGO_URI'),
  gatewaySecret: required('GATEWAY_SECRET'),
  internalKey: process.env.INTERNAL_API_KEY || '',
  logLevel: process.env.LOG_LEVEL || 'info',
  kafkaBrokers: (process.env.KAFKA_BROKERS || '').split(',').map((b) => b.trim()).filter(Boolean),
};
