// Daily overdue check (node-cron).
// Every "sent" invoice whose due date has passed becomes "overdue" and an
// invoice.overdue event is published (-> reminder email to the client).
import cron from 'node-cron';
import { Invoice } from '../models/Invoice.js';
import { publishInvoiceEvent } from './events.js';
import { logger } from '../lib/logger.js';
import { config } from '../config.js';
import { invalidateDashboard } from '../lib/cache.js';

export async function runOverdueCheck(extraFilter = {}) {
  const now = new Date();
  const candidates = await Invoice.find({ status: 'sent', dueDate: { $lt: now }, ...extraFilter }, { _id: 1 }).lean();
  let marked = 0;

  for (const { _id } of candidates) {
    // Atomic "only if still sent": if the job runs twice at once, only one
    // run wins for each invoice, so the client never gets two reminders.
    const invoice = await Invoice.findOneAndUpdate({ _id, status: 'sent' }, { $set: { status: 'overdue', overdueAt: now } }, { new: true });
    if (invoice) {
      publishInvoiceEvent('invoice.overdue', invoice);
      invalidateDashboard(invoice.userId);
      marked++;
    }
  }
  logger.info({ marked, checked: candidates.length }, 'overdue check finished');
  return marked;
}

export function scheduleOverdueJob() {
  if (!cron.validate(config.overdueCron)) {
    logger.error({ cron: config.overdueCron }, 'Invalid OVERDUE_CRON - job not scheduled');
    return;
  }
  // NOTE: with several replicas of this service the job would run on each one.
  // A lock document in MongoDB would make it run once (future work).
  cron.schedule(config.overdueCron, () => runOverdueCheck().catch((err) => logger.error({ err }, 'overdue check failed')));
  logger.info({ cron: config.overdueCron }, 'overdue job scheduled');
}
