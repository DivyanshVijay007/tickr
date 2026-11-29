// Sends emails over SMTP with retries.
// Resilience: email never blocks invoicing. A failed send is retried 3 times
// in the background (15s, 30s, 60s); after that a sweeper retries failed
// emails every 2 minutes, so emails go out once SMTP is back.
import nodemailer from 'nodemailer';
import { config } from './config.js';
import { EmailLog } from './models/EmailLog.js';
import { logger } from './lib/logger.js';

const transporter = config.smtp.host
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    })
  : null;

const RETRY_DELAYS = [15000, 30000, 60000];
const MAX_ATTEMPTS = 8; // incl. sweeper retries

// Throttle: emails go out ONE AT A TIME with a gap between them. Many SMTP
// providers (Mailtrap's free plan included) reject bursts of emails, e.g.
// "550 Too many emails per second". Every send waits its turn in this chain.
const MIN_GAP_MS = config.smtp.minIntervalMs;
let queue = Promise.resolve();
let lastSentAt = 0;

function throttledSend(message) {
  const run = async () => {
    const wait = lastSentAt + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    try {
      return await transporter.sendMail(message);
    } finally {
      lastSentAt = Date.now();
    }
  };
  const result = queue.then(run, run);
  queue = result.catch(() => {}); // a failed email must not block the next one
  return result;
}

export async function sendLoggedEmail(logId) {
  const log = await EmailLog.findById(logId);
  if (!log || log.status === 'sent') return log;

  log.attempts += 1;
  try {
    if (!transporter) throw new Error('SMTP is not configured');
    await throttledSend({ from: config.mailFrom, to: log.to, subject: log.subject, html: log.html, text: log.text });
    log.status = 'sent';
    log.sentAt = new Date();
    log.error = null;
    logger.info({ to: log.to, type: log.type }, 'email sent');
  } catch (err) {
    log.status = 'failed';
    log.error = err.message;
    logger.warn({ to: log.to, type: log.type, attempt: log.attempts, err: err.message }, 'email failed');
  }
  await log.save();
  return log;
}

/** Send now; on failure schedule the quick retries (not awaited by the caller). */
export async function sendWithRetry(logId, retryIndex = 0) {
  const log = await sendLoggedEmail(logId);
  if (log?.status === 'failed' && retryIndex < RETRY_DELAYS.length) {
    setTimeout(() => sendWithRetry(logId, retryIndex + 1).catch(() => {}), RETRY_DELAYS[retryIndex]);
  }
}

export function startRetrySweeper() {
  setInterval(async () => {
    try {
      const stale = await EmailLog.find(
        { status: { $in: ['failed', 'pending'] }, attempts: { $lt: MAX_ATTEMPTS }, updatedAt: { $lt: new Date(Date.now() - 60000) } },
        { _id: 1 },
      ).limit(20);
      for (const { _id } of stale) await sendLoggedEmail(_id);
      if (stale.length) logger.info({ count: stale.length }, 'retry sweeper ran');
    } catch (err) {
      logger.error({ err: err.message }, 'retry sweeper failed');
    }
  }, 2 * 60 * 1000);
}
