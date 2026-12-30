import mongoose from 'mongoose';
import { examField } from './shared.js';

const examinationSchema = new mongoose.Schema({
  exam: { ...examField, unique: true },
  stages: [{ type: String, trim: true, maxlength: 80 }],
  years: [{ type: Number, min: 1900, max: 2200 }],
  paperNames: [{ type: String, trim: true, maxlength: 160 }],
  active: { type: Boolean, default: true, index: true },
}, { timestamps: true });

export default mongoose.model('Examination', examinationSchema, 'examinations');

