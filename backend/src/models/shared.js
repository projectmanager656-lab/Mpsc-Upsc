import mongoose from 'mongoose';

export const EXAMS = ['MPSC', 'UPSC'];
export const CONTENT_STATES = ['draft', 'preview', 'source_checked', 'published', 'archived'];

export const publicationFields = {
  status: { type: String, enum: CONTENT_STATES, default: 'draft', index: true },
  publishedAt: { type: Date, default: null },
  archivedAt: { type: Date, default: null },
  sourceCheck: {
    verified: { type: Boolean, default: false },
    sourceUrl: { type: String, trim: true, maxlength: 2048, default: '' },
    checkedAt: { type: Date, default: null },
    checkedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
};

export const examField = {
  type: String,
  enum: EXAMS,
  required: true,
  index: true,
};

