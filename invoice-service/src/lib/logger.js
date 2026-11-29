// NOTE: the files in src/lib are intentionally duplicated in every service.
// Each service is deployed independently (separate Render app), so they
// cannot import code from a sibling folder.
import pino from 'pino';
import { config } from '../config.js';

const pretty = process.env.NODE_ENV !== 'production';

export const logger = pino({
  level: config.logLevel,
  base: { service: config.serviceName },
  transport: pretty
    ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } }
    : undefined,
});
