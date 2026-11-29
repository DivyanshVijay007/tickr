import mongoose from 'mongoose';

const timeEntrySchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true }, // copied from project for fast filters
    description: { type: String, default: '' },
    startTime: { type: Date, required: true },
    endTime: { type: Date, default: null }, // null while the timer is running
    durationMinutes: { type: Number, default: 0 },
    billable: { type: Boolean, default: true },
    isRunning: { type: Boolean, default: false },
    // Set when the entry is put on an invoice. A billed entry is LOCKED:
    // it cannot be edited, deleted or billed again.
    billed: { type: Boolean, default: false },
    invoiceId: { type: String, default: null },
  },
  { timestamps: true, versionKey: false },
);

timeEntrySchema.index({ userId: 1, startTime: -1 });
timeEntrySchema.index({ userId: 1, clientId: 1, billed: 1 });

// Only ONE running timer per user - enforced by the database itself,
// so even two quick "start" clicks can never create two timers.
timeEntrySchema.index({ userId: 1 }, { unique: true, partialFilterExpression: { isRunning: true }, name: 'one_running_timer' });

export const TimeEntry = mongoose.model('TimeEntry', timeEntrySchema);

export function minutesBetween(start, end) {
  return Math.max(1, Math.round((new Date(end) - new Date(start)) / 60000));
}
