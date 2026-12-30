import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null, index: true },
  action: { type: String, required: true, maxlength: 80 },
  targetType: { type: String, maxlength: 80, default: '' },
  targetId: { type: String, maxlength: 80, default: '' },
  outcome: { type: String, enum: ['success', 'failure'], required: true },
  requestId: { type: String, maxlength: 80, default: '' },
}, { timestamps: true });

export default mongoose.model('AuditLog', schema, 'auditLogs');
