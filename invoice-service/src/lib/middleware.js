import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { logger } from './logger.js';

/** Error with an HTTP status code. Throw it anywhere in a route. */
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/** Every request carries an id so one user action can be traced across services. */
export function requestId(req, res, next) {
  req.id = req.headers['x-request-id'] || randomUUID();
  res.setHeader('x-request-id', req.id);
  next();
}

/**
 * The JWT is verified ONLY at the gateway. The gateway then sends x-user-id
 * plus a shared secret. We only trust x-user-id when the secret matches, so
 * nobody can call a service directly and pretend to be another user.
 */
export function requireUser(req, res, next) {
  const userId = req.headers['x-user-id'];
  if (req.headers['x-gateway-secret'] !== config.gatewaySecret || !userId) {
    return next(new HttpError(401, 'Unauthorized'));
  }
  req.userId = userId;
  req.userEmail = req.headers['x-user-email'];
  next();
}

/** Service-to-service routes (/internal/*) need the internal API key. */
export function requireInternal(req, res, next) {
  if (req.headers['x-internal-key'] !== config.internalKey) {
    return next(new HttpError(403, 'Forbidden'));
  }
  next();
}

/** Validate req.body or req.query with a zod schema. Parsed data -> req.valid[source]. */
export const validate = (schema, source = 'body') => (req, res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) {
    return next(new HttpError(400, 'Validation failed', result.error.flatten().fieldErrors));
  }
  req.valid = { ...(req.valid || {}), [source]: result.data };
  next();
};

export function notFound(req, res) {
  res.status(404).json({ error: { message: 'Not found' } });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  let status = err.status || err.statusCode || 500;
  let message = err.message;
  let details = err.details;

  if (err.name === 'CastError') {
    status = 400;
    message = 'Invalid id';
  } else if (err.code === 11000) {
    status = 409;
    message = 'Duplicate value';
    details = err.keyValue;
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Invalid JSON body';
  }

  if (status >= 500) {
    logger.error({ err, reqId: req.id }, 'unhandled error');
    message = 'Internal server error';
  }
  res.status(status).json({ error: { message, details } });
}
