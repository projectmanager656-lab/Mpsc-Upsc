import mongoose from 'mongoose';
import { examField, publicationFields } from './shared.js';

const mcqSchema = new mongoose.Schema({
  question: { type: String, required: true, trim: true, maxlength: 3000 },
  options: {
    type: [{ type: String, required: true, trim: true, maxlength: 1000 }],
    validate: { validator: (options) => options.length === 4, message: 'A question must have exactly four options.' },
    required: true,
  },
  correctAnswer: { type: Number, required: true, min: 0, max: 3 },
  explanation: { type: String, required: true, trim: true, maxlength: 5000 },
  subject: { type: String, trim: true, maxlength: 120, default: '' },
  topic: { type: String, trim: true, maxlength: 160, default: '' },
  reference: { type: String, trim: true, maxlength: 2048, default: '' },
  exam: examField,
  language: { type: String, required: true, trim: true, maxlength: 40 },
  ...publicationFields,
}, { timestamps: true });

mcqSchema.index({ exam: 1, status: 1, language: 1 });
export default mongoose.model('Mcq', mcqSchema, 'mcqs');

