import mongoose from 'mongoose';

export const STATUSES = ['draft', 'sent', 'paid', 'overdue'];

const lineItemSchema = new mongoose.Schema(
  {
    description: { type: String, required: true },
    quantity: { type: Number, required: true, min: 0 }, // hours
    rate: { type: Number, required: true, min: 0 },
    amount: { type: Number, required: true },
    timeEntryIds: { type: [String], default: [] }, // empty for manual items
  },
  { _id: false },
);

const invoiceSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    number: { type: String, required: true },
    clientId: { type: String, required: true, index: true },
    status: { type: String, enum: STATUSES, default: 'draft', index: true },
    issueDate: { type: Date, required: true },
    dueDate: { type: Date, required: true },
    lineItems: { type: [lineItemSchema], default: [] },
    subtotal: { type: Number, required: true },
    taxRate: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    total: { type: Number, required: true },
    currency: { type: String, default: 'INR' },
    notes: { type: String, default: '' },
    // Snapshots: copied at creation so old invoices never change when the
    // client or the freelancer later edits their details.
    clientSnapshot: { name: String, email: String, company: String, address: String },
    senderSnapshot: { name: String, businessName: String, address: String, taxId: String, email: String, phone: String },
    timeEntryIds: { type: [String], default: [] },
    sentAt: Date,
    paidAt: Date,
    overdueAt: Date,
    publicToken: { type: String, index: true, sparse: true },
  },
  { timestamps: true, versionKey: false },
);

invoiceSchema.index({ userId: 1, number: 1 }, { unique: true });

export const Invoice = mongoose.model('Invoice', invoiceSchema);

// ---- State machine ----------------------------------------------------------
// The only allowed moves. Everything else is rejected with 409.
export const TRANSITIONS = {
  draft: ['sent'],
  sent: ['paid', 'overdue'],
  overdue: ['paid'],
  paid: [],
};

export function canTransition(from, to) {
  return TRANSITIONS[from]?.includes(to) ?? false;
}
