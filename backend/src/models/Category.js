import mongoose from 'mongoose';
import { publicationFields } from './shared.js';

const categorySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  type: { type: String, required: true, enum: ['subject', 'topic', 'tag', 'language', 'resource', 'examination'] },
  parent: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null },
  exam: { type: String, enum: ['MPSC', 'UPSC'], default: null },
  order: { type: Number, default: 0 },
  active: { type: Boolean, default: true, index: true },
  ...publicationFields,
}, { timestamps: true });

categorySchema.index({ type: 1, name: 1 });
export default mongoose.model('Category', categorySchema, 'categories');

