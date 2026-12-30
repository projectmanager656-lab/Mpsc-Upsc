import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  admin: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true, index: true },
  tokenHash: { type: String, required: true, unique: true, select: false },
  csrfHash: { type: String, required: true, select: false },
  expiresAt: { type: Date, required: true, expires: 0 },
  revokedAt: { type: Date, default: null },
  lastUsedAt: { type: Date, default: Date.now },
}, { timestamps: true });

export default mongoose.model('AdminSession', schema, 'adminSessions');
