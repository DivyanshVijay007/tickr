import mongoose from 'mongoose';

const clientSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true }, // owner (from the gateway)
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    company: { type: String, default: '' },
    address: { type: String, default: '' },
    phone: { type: String, default: '' },
    paymentTermsDays: { type: Number, default: 15, min: 0 },
    notes: { type: String, default: '' },
    archived: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false },
);

export const Client = mongoose.model('Client', clientSchema);
