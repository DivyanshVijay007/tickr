import { TimeEntry } from './models/TimeEntry.js';

export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Unbilled billable minutes grouped by a field ("$clientId" or "$projectId") -> Map<id, minutes>. */
export async function unbilledMinutesBy(userId, field) {
  const rows = await TimeEntry.aggregate([
    { $match: { userId, isRunning: false, billable: true, billed: false } },
    { $group: { _id: field, minutes: { $sum: '$durationMinutes' } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.minutes]));
}

export async function minutesByProject(userId) {
  const rows = await TimeEntry.aggregate([
    { $match: { userId, isRunning: false } },
    {
      $group: {
        _id: '$projectId',
        total: { $sum: '$durationMinutes' },
        unbilled: {
          $sum: { $cond: [{ $and: [{ $eq: ['$billable', true] }, { $eq: ['$billed', false] }] }, '$durationMinutes', 0] },
        },
      },
    },
  ]);
  return new Map(rows.map((r) => [String(r._id), r]));
}

export const PROJECT_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6'];
