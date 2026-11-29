// Listens to RabbitMQ and turns events into emails.
import { subscribe } from './lib/rabbit.js';
import { logger } from './lib/logger.js';
import { EmailLog } from './models/EmailLog.js';
import { buildEmail } from './templates.js';
import { sendWithRetry } from './mailer.js';

const EVENTS = ['user.registered', 'invoice.sent', 'invoice.paid', 'invoice.overdue'];

export async function registerConsumers() {
  await subscribe('notification.events', EVENTS, async (event) => {
    // Idempotency: the same event delivered twice is ignored
    if (await EmailLog.exists({ eventId: event.eventId })) {
      logger.info({ eventId: event.eventId }, 'duplicate event ignored');
      return;
    }

    const email = buildEmail(event);
    if (!email?.to) {
      logger.warn({ type: event.type }, 'no email for this event');
      return;
    }

    let log;
    try {
      log = await EmailLog.create({
        eventId: event.eventId,
        userId: event.data?.userId,
        type: event.type,
        ...email,
        meta: { invoiceNumber: event.data?.number },
      });
    } catch (err) {
      if (err.code === 11000) return; // another delivery of the same event won the race
      throw err;
    }

    // Do not wait for SMTP: ack the message now, send (and retry) in the background
    sendWithRetry(log._id).catch((err) => logger.error({ err: err.message }, 'send failed'));
  });
}
