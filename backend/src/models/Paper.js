import mongoose from 'mongoose';
import { examField, publicationFields } from './shared.js';

const answerKeySchema = new mongoose.Schema({
  workflowStatus: { type: String, enum: ['draft', 'preview', 'source_checked', 'published', 'archived'], default: 'draft' },
  sourceCheck: {
    verified: { type: Boolean, default: false },
    sourceUrl: { type: String, trim: true, maxlength: 2048, default: '' },
    checkedAt: { type: Date, default: null },
    checkedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  publishedAt: { type: Date, default: null },
  verifiedAt: { type: Date, default: null },
  status: { type: String, enum: ['FINAL', 'PROVISIONAL', 'REVISED', 'UNAVAILABLE'], default: 'UNAVAILABLE' },
  url: { type: String, trim: true, maxlength: 2048, default: '' },
  sourceUrl: { type: String, trim: true, maxlength: 2048, default: '' },
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
  issueDate: { type: Date, default: null },
  history: [{
    status: { type: String, enum: ['FINAL', 'PROVISIONAL', 'REVISED', 'UNAVAILABLE'], required: true },
    url: { type: String, trim: true, maxlength: 2048, default: '' },
    issueDate: { type: Date, default: null },
    recordedAt: { type: Date, default: Date.now },
    note: { type: String, trim: true, maxlength: 500, default: '' },
  }],
}, { _id: false });

const paperSchema = new mongoose.Schema({
  exam: examField,
  stage: { type: String, required: true, trim: true, maxlength: 80 },
  year: { type: Number, required: true, min: 1900, max: 2200 },
  paper: { type: String, required: true, trim: true, maxlength: 160 },
  language: { type: String, required: true, trim: true, maxlength: 40 },
  set: { type: String, trim: true, maxlength: 40, default: '' },
  paperUrl: { type: String, trim: true, maxlength: 2048, default: '' },
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
  sourceUrl: { type: String, trim: true, maxlength: 2048, default: '' },
  rights: { type: String, trim: true, maxlength: 1000, default: '' },
  verifiedAt: { type: Date, default: null },
  answerKey: { type: answerKeySchema, default: () => ({}) },
  ...publicationFields,
}, { timestamps: true });

paperSchema.pre('validate', function validatePaperSource() {
  if (!this.paperUrl && !this.documentId) this.invalidate('paperUrl', 'A source URL or uploaded PDF is required.');
});

paperSchema.index({ exam: 1, stage: 1, year: -1, status: 1 });
paperSchema.index({ status: 1, publishedAt: -1 });

export default mongoose.model('Paper', paperSchema, 'papers');

