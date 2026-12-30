import mongoose from 'mongoose';
import { examField, publicationFields } from './shared.js';

const practiceSetSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 180 },
  exam: examField,
  stage: { type: String, required: true, trim: true, maxlength: 80 },
  questions: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Mcq' }],
  language: { type: String, required: true, trim: true, maxlength: 40 },
  subject: { type: String, trim: true, maxlength: 120, default: '' },
  topic: { type: String, trim: true, maxlength: 160, default: '' },
  questionCount: { type: Number, min: 0, max: 200, default: 0 },
  durationMinutes: { type: Number, min: 1, max: 360, default: 60 },
  marksPerQuestion: { type: Number, min: 0, max: 100, default: 1 },
  negativeMarking: { type: Number, min: 0, max: 100, default: 0 },
  randomizeQuestions: { type: Boolean, default: true },
  randomizeOptions: { type: Boolean, default: false },
  ...publicationFields,
}, { timestamps: true });

practiceSetSchema.index({ exam: 1, stage: 1, status: 1 });
practiceSetSchema.index({ status: 1, publishedAt: -1 });
export default mongoose.model('PracticeSet', practiceSetSchema, 'practiceSets');

