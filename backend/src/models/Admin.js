import mongoose from 'mongoose';

const adminSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, trim: true, lowercase: true, unique: true, maxlength: 254 },
  passwordHash: { type: String, required: true, select: false },
  active: { type: Boolean, default: true, index: true },
  lastLoginAt: { type: Date, default: null },
  resetTokenHash: { type: String, select: false, default: null },
  resetExpiresAt: { type: Date, select: false, default: null },
}, { timestamps: true });

export default mongoose.model('Admin', adminSchema, 'admins');

