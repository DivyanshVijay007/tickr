// Locking / unlocking time entries when they are put on (or removed from) an invoice.
// Used by BOTH the internal HTTP route (synchronous, during invoice creation)
// and the RabbitMQ consumer (invoice.created / invoice.deleted events).
// Both operations are idempotent: running them twice has the same result.
import mongoose from 'mongoose';
import { TimeEntry } from '../models/TimeEntry.js';

const toIds = (ids = []) => ids.filter((id) => mongoose.isValidObjectId(id)).map((id) => new mongoose.Types.ObjectId(String(id)));

export async function lockEntries({ userId, invoiceId, ids }) {
  const objectIds = toIds(ids);
  if (!userId || !invoiceId || objectIds.length === 0) return { ok: true, locked: 0 };

  // Only lock entries that are free (or already locked by THIS invoice)
  const result = await TimeEntry.updateMany(
    { userId, _id: { $in: objectIds }, isRunning: false, $or: [{ billed: false }, { invoiceId }] },
    { $set: { billed: true, invoiceId } },
  );

  const lockedByThis = await TimeEntry.countDocuments({ userId, _id: { $in: objectIds }, invoiceId });
  if (lockedByThis !== objectIds.length) {
    // Something was already billed elsewhere: undo our partial lock
    await TimeEntry.updateMany({ userId, _id: { $in: objectIds }, invoiceId }, { $set: { billed: false, invoiceId: null } });
    return { ok: false, locked: 0 };
  }
  return { ok: true, locked: result.modifiedCount };
}

export async function unlockEntries({ userId, invoiceId, ids }) {
  if (!userId || !invoiceId) return { ok: true, unlocked: 0 };
  const filter = { userId, invoiceId };
  if (ids?.length) filter._id = { $in: toIds(ids) };
  const result = await TimeEntry.updateMany(filter, { $set: { billed: false, invoiceId: null } });
  return { ok: true, unlocked: result.modifiedCount };
}
