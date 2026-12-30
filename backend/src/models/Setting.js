import mongoose from 'mongoose';

const settingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
  websiteTitle: { type: String, trim: true, maxlength: 160, default: 'AASHA-SM MPSC / UPSC Free Study Hub' },
  logoUrl: { type: String, trim: true, maxlength: 2048, default: '' },
  footerText: { type: String, trim: true, maxlength: 1000, default: '' },
  disclaimer: { type: String, trim: true, maxlength: 5000, default: '' },
  privacyText: { type: String, trim: true, maxlength: 10000, default: '' },
  contactEmail: { type: String, trim: true, lowercase: true, maxlength: 254, default: '' },
  supportedLanguages: { type: [String], default: ['English', 'Marathi'] },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  archivedAt: { type: Date, default: null },
}, { timestamps: true });

export default mongoose.model('Setting', settingSchema, 'settings');

