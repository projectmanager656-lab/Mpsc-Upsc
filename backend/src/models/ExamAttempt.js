import mongoose from 'mongoose';

const snapshotSchema = new mongoose.Schema({
  question: { type: mongoose.Schema.Types.ObjectId, ref: 'Mcq', required: true },
  prompt: { type: String, required: true },
  options: { type: [String], required: true },
  correctIndex: { type: Number, required: true, min: 0, max: 3 },
  explanation: { type: String, required: true },
  reference: { type: String, default: '' },
  subject: { type: String, default: '' },
  topic: { type: String, default: '' },
  optionOrder: { type: [Number], required: true },
}, { _id: false });

const answerSchema = new mongoose.Schema({
  question: { type: mongoose.Schema.Types.ObjectId, required: true },
  selectedIndex: { type: Number, min: 0, max: 3, required: true },
}, { _id: false });

const attemptSchema = new mongoose.Schema({
  tokenHash: { type: String, required: true, unique: true, select: false },
  participantHash: { type: String, required: true, index: true, select: false },
  practiceSet: { type: mongoose.Schema.Types.ObjectId, ref: 'PracticeSet', required: true },
  setTitle: { type: String, required: true },
  exam: { type: String, enum: ['MPSC', 'UPSC'], required: true },
  stage: { type: String, required: true },
  durationSeconds: { type: Number, required: true },
  marksPerQuestion: { type: Number, required: true, min: 0 },
  negativeMarking: { type: Number, required: true, min: 0 },
  startedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true, index: true },
  submittedAt: { type: Date, default: null },
  status: { type: String, enum: ['in_progress', 'submitted', 'expired'], default: 'in_progress', index: true },
  questionSnapshot: { type: [snapshotSchema], required: true },
  answers: { type: [answerSchema], default: [] },
  markedForReview: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Mcq' }],
  result: { type: mongoose.Schema.Types.Mixed, default: null },
}, { timestamps: true });

attemptSchema.index({ participantHash: 1, createdAt: -1 });
attemptSchema.index({ participantHash: 1, status: 1, submittedAt: -1 });
export default mongoose.model('ExamAttempt', attemptSchema, 'examAttempts');
