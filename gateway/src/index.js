// API Gateway (:4000) - the ONLY public entry point for the frontend.
//  1. Security headers, CORS, rate limiting, request ids
//  2. Strips headers a client could use to impersonate someone
//  3. Verifies the JWT once, then passes x-user-id to the services
//  4. Proxies /api/<area>/* to the right microservice
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';
import pino from 'pino';
import { pinoHttp } from 'pino-http';
import { randomUUID } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { config } from './config.js';

const logger = pino({
  level: config.logLevel,
  base: { service: 'gateway' },
  transport:
    process.env.NODE_ENV !== 'production'
      ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } }
      : undefined,
});

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // behind Render's proxy: use the real client IP for rate limiting

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin: (origin, cb) => cb(null, !origin || config.frontendUrls.includes(origin) || /^http:\/\/localhost:\d+$/.test(origin)),
    exposedHeaders: ['x-request-id', 'content-disposition', 'x-served-by'],
  }),
);

// --- which gateway instance answered --------------------------------------
// With several gateway copies behind nginx (docker-compose), this header shows
// the load balancer spreading requests across them.
app.use((req, res, next) => {
  res.setHeader('x-served-by', config.instanceName);
  next();
});

// --- request id + logging ------------------------------------------------
app.use((req, res, next) => {
  req.id = req.headers['x-request-id'] || randomUUID();
  req.headers['x-request-id'] = req.id; // forwarded to the services
  res.setHeader('x-request-id', req.id);
  next();
});
app.use(pinoHttp({ logger, genReqId: (req) => req.id, autoLogging: { ignore: (req) => req.url === '/health' || req.url === '/healthz' } }));

// --- strip spoofable headers ---------------------------------------------
// A client must never be able to set these itself.
const PRIVATE_HEADERS = ['x-user-id', 'x-user-email', 'x-gateway-secret', 'x-internal-key'];
app.use((req, res, next) => {
  for (const h of PRIVATE_HEADERS) delete req.headers[h];
  next();
});

// --- hide internal routes --------------------------------------------------
app.use((req, res, next) => {
  if (req.path.toLowerCase().includes('/internal')) return res.status(404).json({ error: { message: 'Not found' } });
  next();
});

// --- liveness: instant, used by Render's health check. It must not wait on
// other services: on the free plan they may be asleep, and a slow check makes
// Render mark the gateway unhealthy and stop routing traffic to it.
app.get('/healthz', (req, res) => res.json({ gateway: 'ok', instance: config.instanceName }));

// --- health: also pings every service (handy to wake Render free instances)
app.get('/health', async (req, res) => {
  const entries = await Promise.all(
    // A sleeping Render service first answers with an error page while it
    // wakes up, so keep asking (up to ~60s) until it really responds.
    Object.entries(config.services).map(async ([name, url]) => {
      const deadline = Date.now() + 60000;
      while (true) {
        try {
          const r = await fetch(`${url}/health`, { signal: AbortSignal.timeout(30000) });
          if (r.ok) return [name, await r.json()];
        } catch {
          // still waking up
        }
        if (Date.now() > deadline) return [name, { status: 'down' }];
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
    }),
  );
  const services = Object.fromEntries(entries);
  const allOk = Object.values(services).every((s) => s.status === 'ok');
  res.status(allOk ? 200 : 503).json({ gateway: 'ok', instance: config.instanceName, services });
});

// --- rate limiting ----------------------------------------------------------
const limitMessage = { error: { message: 'Too many requests, please try again later' } };
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false, message: limitMessage }));
app.use(
  ['/api/auth/login', '/api/auth/register'],
  rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: limitMessage }),
);

// --- JWT check ---------------------------------------------------------------
const PUBLIC_ROUTES = [
  { method: 'POST', path: /^\/api\/auth\/(login|register)\/?$/ },
  { method: 'GET', path: /^\/api\/invoices\/public\/[a-f0-9]+\/pdf\/?$/ }, // link inside the client's email
];

app.use('/api', (req, res, next) => {
  const fullPath = req.originalUrl.split('?')[0];
  if (req.method === 'OPTIONS') return next();
  if (PUBLIC_ROUTES.some((r) => r.method === req.method && r.path.test(fullPath))) return next();

  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: { message: 'Missing token' } });

  try {
    const payload = jwt.verify(token, config.jwtSecret);
    // Downstream services trust these ONLY together with the gateway secret
    req.headers['x-user-id'] = payload.sub;
    req.headers['x-user-email'] = payload.email;
    req.headers['x-gateway-secret'] = config.gatewaySecret;
    next();
  } catch {
    res.status(401).json({ error: { message: 'Invalid or expired token' } });
  }
});

// --- proxies -------------------------------------------------------------------
// /api/clients/123 -> CORE_URL/clients/123  (the /api prefix is removed)
function proxyTo(target, paths) {
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    pathFilter: paths,
    pathRewrite: { '^/api': '' },
    proxyTimeout: 70000,
    on: {
      error: (err, req, res) => {
        logger.error({ err: err.message, target }, 'proxy error');
        if (!res.headersSent) res.writeHead?.(502, { 'Content-Type': 'application/json' });
        res.end?.(JSON.stringify({ error: { message: 'Service unavailable, please try again' } }));
      },
    },
  });
}

app.use(proxyTo(config.services.auth, ['/api/auth']));
app.use(proxyTo(config.services.core, ['/api/clients', '/api/projects', '/api/time']));
app.use(proxyTo(config.services.invoice, ['/api/invoices', '/api/dashboard']));
app.use(proxyTo(config.services.notification, ['/api/notifications']));

app.get('/', (req, res) => res.json({ name: 'Tickr API Gateway', health: '/health' }));
app.use((req, res) => res.status(404).json({ error: { message: 'Not found' } }));

app.listen(config.port, () => logger.info(`gateway ${config.instanceName} listening on :${config.port}`));
