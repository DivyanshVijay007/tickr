import mongoose from 'mongoose';

// One counter document per user. $inc is atomic in MongoDB, so two invoices
// created at the same moment can never get the same number.
const counterSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true },
  seq: { type: Number, default: 0 },
});

export const Counter = mongoose.model('Counter', counterSchema);

export async function nextInvoiceNumber(userId, prefix = 'INV') {
  const counter = await Counter.findOneAndUpdate({ userId }, { $inc: { seq: 1 } }, { upsert: true, new: true });
  return `${prefix}-${String(counter.seq).padStart(4, '0')}`; // INV-0001
}
