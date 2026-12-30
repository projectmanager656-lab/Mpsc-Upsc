import mongoose from 'mongoose';

const documentSchema = new mongoose.Schema({
  storageKey: { type: String, required: true, unique: true, select: false },
  originalName: { type: String, required: true, trim: true, maxlength: 240 },
  mimeType: { type: String, required: true, enum: ['application/pdf'], default: 'application/pdf' },
  size: { type: Number, required: true, min: 1, max: 25 * 1024 * 1024 },
  sha256: { type: String, required: true, match: /^[a-f\d]{64}$/i },
  status: { type: String, enum: ['draft', 'published', 'archived'], default: 'draft', index: true },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
}, { timestamps: true });

export default mongoose.model('Document', documentSchema, 'documents');
