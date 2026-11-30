import mongoose from 'mongoose';

// One row per event read from the Kafka `tickr.activity` topic.
// eventId is UNIQUE: if Kafka delivers a message twice (at-least-once
// delivery), the second insert is ignored - the consumer is idempotent.
const activitySchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    type: { type: String, required: true }, // e.g. invoice.paid
    title: { type: String, required: true }, // human-readable line for the feed
    occurredAt: { type: Date, required: true },
    // where it came from in the Kafka log (handy to explain offsets in the viva)
    kafka: { partition: Number, offset: String },
    data: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true, versionKey: false },
);
activitySchema.index({ userId: 1, occurredAt: -1 });

export const Activity = mongoose.model('Activity', activitySchema);
