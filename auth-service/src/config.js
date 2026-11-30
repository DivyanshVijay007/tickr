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
  serviceName: 'auth-service',
  port: Number(process.env.PORT || 4001),
  dbName: 'tickr_auth',
  mongoUri: required('MONGO_URI'),
  rabbitUrl: process.env.RABBITMQ_URL || '',
  gatewaySecret: required('GATEWAY_SECRET'),
  internalKey: required('INTERNAL_API_KEY'),
  logLevel: process.env.LOG_LEVEL || 'info',
  kafkaBrokers: (process.env.KAFKA_BROKERS || '').split(',').map((b) => b.trim()).filter(Boolean),
  jwtSecret: required('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
};
