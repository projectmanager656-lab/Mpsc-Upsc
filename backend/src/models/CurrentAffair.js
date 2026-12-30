import mongoose from 'mongoose';
import { examField, publicationFields } from './shared.js';

const currentAffairSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 240 },
  text: { type: String, required: true, trim: true, maxlength: 12000 },
  sourceUrl: { type: String, required: true, trim: true, maxlength: 2048 },
  language: { type: String, required: true, trim: true, maxlength: 40 },
  exams: { type: [{ type: String, enum: ['MPSC', 'UPSC'] }], required: true, validate: (values) => values.length > 0 },
  subjectTags: [{ type: String, trim: true, maxlength: 80 }],
  publishedForDate: { type: Date, default: null },
  verifiedAt: { type: Date, default: null },
  ...publicationFields,
}, { timestamps: true });

currentAffairSchema.index({ status: 1, publishedForDate: -1 });
currentAffairSchema.index({ status: 1, publishedAt: -1 });
export default mongoose.model('CurrentAffair', currentAffairSchema, 'currentAffairs');

