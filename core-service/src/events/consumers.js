// Core consumes invoice events from RabbitMQ to keep time entries in sync.
//  invoice.created -> lock the billed entries
//  invoice.deleted -> unlock them (a draft invoice was deleted)
// The invoice service also locks synchronously at creation time; this
// consumer is the event-driven safety net, and both are idempotent.
import { subscribe } from '../lib/rabbit.js';
import { logger } from '../lib/logger.js';
import { lockEntries, unlockEntries } from '../services/locking.js';

export async function registerConsumers() {
  await subscribe('core.invoice-events', ['invoice.created', 'invoice.deleted'], async (event) => {
    const { userId, invoiceId, timeEntryIds } = event.data || {};
    if (event.type === 'invoice.created') {
      const r = await lockEntries({ userId, invoiceId, ids: timeEntryIds });
      logger.info({ invoiceId, ...r }, 'entries locked from event');
    } else if (event.type === 'invoice.deleted') {
      const r = await unlockEntries({ userId, invoiceId, ids: timeEntryIds });
      logger.info({ invoiceId, ...r }, 'entries unlocked from event');
    }
  });
}
