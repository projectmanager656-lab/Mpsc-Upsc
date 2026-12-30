import mongoose from 'mongoose';
import { examField, publicationFields } from './shared.js';

const resourceSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 240 },
  description: { type: String, required: true, trim: true, maxlength: 3000 },
  sourceUrl: { type: String, required: true, trim: true, maxlength: 2048 },
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
  language: { type: String, required: true, trim: true, maxlength: 40 },
  exam: examField,
  category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null },
  verifiedAt: { type: Date, default: null },
  ...publicationFields,
}, { timestamps: true });

resourceSchema.index({ exam: 1, status: 1, category: 1 });
resourceSchema.index({ status: 1, publishedAt: -1 });
export default mongoose.model('Resource', resourceSchema, 'resources');

