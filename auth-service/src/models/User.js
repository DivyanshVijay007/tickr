import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    // Business profile - copied onto every invoice as the "From" details
    business: {
      name: { type: String, default: '' },
      address: { type: String, default: '' },
      taxId: { type: String, default: '' },
      phone: { type: String, default: '' },
    },
    currency: { type: String, default: 'INR' },
    defaultTaxRate: { type: Number, default: 18 },
    invoicePrefix: { type: String, default: 'INV' },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash; // never send the hash to anyone
        return ret;
      },
    },
  },
);

export const User = mongoose.model('User', userSchema);
