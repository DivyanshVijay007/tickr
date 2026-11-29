import mongoose from 'mongoose';

const projectSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    hourlyRate: { type: Number, required: true, min: 0 },
    color: { type: String, default: '#6366f1' },
    archived: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false },
);

export const Project = mongoose.model('Project', projectSchema);
