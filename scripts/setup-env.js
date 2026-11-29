// Writes a .env file into every service from ONE root file: .env.shared
//  1. Creates .env.shared from .env.shared.example if it does not exist
//  2. Generates random secrets (JWT, gateway, internal key) the first time
//  3. Writes <service>/.env and frontend/.env with local URLs + shared values
import fs from 'node:fs';
import crypto from 'node:crypto';

const SHARED = '.env.shared';

function parseEnv(text) {
  const out = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
  return out;
}

if (!fs.existsSync(SHARED)) {
  fs.copyFileSync('.env.shared.example', SHARED);
  console.log(`Created ${SHARED} from the example.`);
}

let sharedText = fs.readFileSync(SHARED, 'utf8');
const shared = parseEnv(sharedText);

// Generate secrets once and save them back into .env.shared
for (const key of ['JWT_SECRET', 'GATEWAY_SECRET', 'INTERNAL_API_KEY']) {
  if (!shared[key]) {
    shared[key] = crypto.randomBytes(32).toString('hex');
    sharedText = sharedText.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=${shared[key]}`);
  }
}
fs.writeFileSync(SHARED, sharedText);

const common = {
  MONGO_URI: shared.MONGO_URI,
  RABBITMQ_URL: shared.RABBITMQ_URL,
  GATEWAY_SECRET: shared.GATEWAY_SECRET,
  INTERNAL_API_KEY: shared.INTERNAL_API_KEY,
  LOG_LEVEL: 'info',
};

const files = {
  'gateway/.env': {
    PORT: 4000,
    JWT_SECRET: shared.JWT_SECRET,
    GATEWAY_SECRET: shared.GATEWAY_SECRET,
    FRONTEND_URL: 'http://localhost:5173',
    AUTH_URL: 'http://localhost:4001',
    CORE_URL: 'http://localhost:4002',
    INVOICE_URL: 'http://localhost:4003',
    NOTIFICATION_URL: 'http://localhost:4004',
    LOG_LEVEL: 'info',
  },
  'auth-service/.env': { PORT: 4001, ...common, JWT_SECRET: shared.JWT_SECRET, JWT_EXPIRES_IN: '1d' },
  'core-service/.env': { PORT: 4002, ...common },
  'invoice-service/.env': {
    PORT: 4003,
    ...common,
    CORE_URL: 'http://localhost:4002',
    AUTH_URL: 'http://localhost:4001',
    PUBLIC_BASE_URL: 'http://localhost:4000',
    OVERDUE_CRON: '0 9 * * *',
  },
  'notification-service/.env': {
    PORT: 4004,
    ...common,
    SMTP_HOST: shared.SMTP_HOST,
    SMTP_PORT: shared.SMTP_PORT,
    SMTP_USER: shared.SMTP_USER,
    SMTP_PASS: shared.SMTP_PASS,
    MAIL_FROM: shared.MAIL_FROM,
    APP_URL: 'http://localhost:5173',
  },
  'frontend/.env': { VITE_API_URL: 'http://localhost:4000' },
};

for (const [file, vars] of Object.entries(files)) {
  const body = Object.entries(vars)
    .map(([k, v]) => `${k}=${/\s/.test(String(v ?? '')) ? `"${v}"` : v ?? ''}`)
    .join('\n');
  fs.writeFileSync(file, body + '\n');
  console.log(`Wrote ${file}`);
}

const missing = ['MONGO_URI', 'RABBITMQ_URL', 'SMTP_USER', 'SMTP_PASS'].filter((k) => !shared[k]);
if (missing.length) {
  console.log(`\n⚠️  Still missing in ${SHARED}: ${missing.join(', ')}`);
  console.log('   Fill them in, then run `npm run setup` again.');
} else {
  console.log('\n✅ All set. Run `npm run dev`.');
}
