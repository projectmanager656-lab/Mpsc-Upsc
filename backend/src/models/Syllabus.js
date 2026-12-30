import mongoose from 'mongoose';
import { examField, publicationFields } from './shared.js';

const topicSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 240 },
  order: { type: Number, default: 0 },
  children: [{ type: String, trim: true, maxlength: 240 }],
}, { _id: true });

const subjectSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  order: { type: Number, default: 0 },
  topics: { type: [topicSchema], default: [] },
}, { _id: true });

const syllabusSchema = new mongoose.Schema({
  exam: examField,
  stage: { type: String, required: true, trim: true, maxlength: 80 },
  year: { type: Number, required: true, min: 1900, max: 2200 },
  subjects: { type: [subjectSchema], default: [] },
  officialPdfUrl: { type: String, trim: true, maxlength: 2048, default: '' },
  sourceUrl: { type: String, trim: true, maxlength: 2048, default: '' },
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
  verifiedAt: { type: Date, default: null },
  previousVersion: { type: mongoose.Schema.Types.ObjectId, ref: 'Syllabus', default: null },
  ...publicationFields,
}, { timestamps: true });

syllabusSchema.index({ exam: 1, stage: 1, year: -1, status: 1 });
syllabusSchema.index({ status: 1, publishedAt: -1 });
export default mongoose.model('Syllabus', syllabusSchema, 'syllabus');

