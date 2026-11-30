import 'dotenv/config';
import { hostname } from 'node:os';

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
  // Name shown in the x-served-by header (e.g. gateway-1 / gateway-2 behind nginx)
  instanceName: process.env.INSTANCE_NAME || process.env.RENDER_INSTANCE_ID || hostname(),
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
  },
};
