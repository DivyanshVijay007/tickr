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
  serviceName: 'notification-service',
  port: Number(process.env.PORT || 4004),
  dbName: 'tickr_notification',
  mongoUri: required('MONGO_URI'),
  rabbitUrl: process.env.RABBITMQ_URL || '',
  gatewaySecret: required('GATEWAY_SECRET'),
  internalKey: required('INTERNAL_API_KEY'),
  logLevel: process.env.LOG_LEVEL || 'info',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 2525),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    // Minimum time between two emails. Mailtrap's free sandbox rejects bursts
    // ("550 Too many emails per second"); measured: ~1 email per 10-12s is safe.
    // Set SMTP_MIN_INTERVAL_MS=0 for a real SMTP provider without this limit.
    minIntervalMs: Number(process.env.SMTP_MIN_INTERVAL_MS ?? 12000),
  },
  mailFrom: process.env.MAIL_FROM || 'Tickr <no-reply@tickr.app>',
  appUrl: (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, ''),
};
