import mongoose from 'mongoose';

// Every email is logged with its status. The eventId is UNIQUE, which is how
// we detect a duplicate RabbitMQ message and avoid sending the same email twice.
const emailLogSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true },
    userId: { type: String, index: true },
    type: { type: String, required: true }, // routing key, e.g. invoice.sent
    to: { type: String, required: true },
    subject: { type: String, required: true },
    html: String,
    text: String,
    status: { type: String, enum: ['pending', 'sent', 'failed'], default: 'pending' },
    attempts: { type: Number, default: 0 },
    error: { type: String, default: null },
    sentAt: Date,
    meta: { invoiceNumber: String },
  },
  { timestamps: true, versionKey: false },
);

export const EmailLog = mongoose.model('EmailLog', emailLogSchema);
