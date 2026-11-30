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
  serviceName: 'gateway',
  port: Number(process.env.PORT || 4000),
  logLevel: process.env.LOG_LEVEL || 'info',
  jwtSecret: required('JWT_SECRET'),
  gatewaySecret: required('GATEWAY_SECRET'),
  frontendUrls: (process.env.FRONTEND_URL || 'http://localhost:5173').split(',').map((s) => s.trim()),
  services: {
    auth: process.env.AUTH_URL || 'http://localhost:4001',
    core: process.env.CORE_URL || 'http://localhost:4002',
    invoice: process.env.INVOICE_URL || 'http://localhost:4003',
    notification: process.env.NOTIFICATION_URL || 'http://localhost:4004',
    // optional: only runs in the Docker setup (needs Kafka)
    ...(process.env.ACTIVITY_URL ? { activity: process.env.ACTIVITY_URL } : {}),
  },
};
