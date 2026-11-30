// Redis cache for the dashboard (optional).
//  - REDIS_URL not set (e.g. on the free Render deploy) -> caching is off and
//    every request just goes to MongoDB.
//  - Redis down -> we log once and fall back to MongoDB; the app keeps working.
//
// Each user's dashboard data lives in ONE Redis hash, `dash:<userId>`, with a
// field per endpoint (summary, revenue:6, recent). When any of the user's
// invoices change we delete that single key, so the next load is fresh.
import { createClient } from 'redis';
import { config } from '../config.js';
import { logger } from './logger.js';

const TTL_SECONDS = 300; // safety net: data is also invalidated on every change
let client = null;

export async function connectRedis() {
  if (!config.redisUrl) {
    logger.info('REDIS_URL not set - dashboard cache is disabled');
    return;
  }
  client = createClient({
    url: config.redisUrl,
    socket: { reconnectStrategy: (retries) => Math.min(retries * 500, 5000) },
  });
  client.on('error', (err) => logger.warn({ err: err.message }, 'Redis error'));
  client.on('ready', () => logger.info('Redis connected'));
  client.connect().catch((err) => logger.warn({ err: err.message }, 'Redis unavailable - cache disabled until it is back'));
}

const ready = () => client?.isReady;
const keyFor = (userId) => `dash:${userId}`;

/**
 * Express helper: serve `field` from the cache, or run `load()`, cache it and send it.
 * Sets `x-cache: HIT | MISS` so the effect is easy to see in the browser dev tools.
 */
export async function cached(req, res, field, load) {
  const key = keyFor(req.userId);
  if (ready()) {
    try {
      const hit = await client.hGet(key, field);
      if (hit) {
        res.setHeader('x-cache', 'HIT');
        return res.type('application/json').send(hit);
      }
    } catch (err) {
      logger.warn({ err: err.message }, 'Redis read failed');
    }
  }

  const data = await load();
  res.setHeader('x-cache', ready() ? 'MISS' : 'OFF');
  res.json(data);

  if (ready()) {
    client
      .multi()
      .hSet(key, field, JSON.stringify(data))
      .expire(key, TTL_SECONDS)
      .exec()
      .catch((err) => logger.warn({ err: err.message }, 'Redis write failed'));
  }
}

/** Drop a user's cached dashboard (call after any invoice change). */
export async function invalidateDashboard(userId) {
  if (!ready() || !userId) return;
  try {
    await client.del(keyFor(userId));
  } catch (err) {
    logger.warn({ err: err.message }, 'Redis invalidate failed');
  }
}

export const redisStatus = () => (!config.redisUrl ? 'off' : ready() ? 'up' : 'down');
