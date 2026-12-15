const mongoose = require('mongoose');

const emailOutboxSchema = new mongoose.Schema({
  recipient: { type: String, required: true, lowercase: true, trim: true, maxlength: 254, index: true },
  template: { type: String, required: true, enum: ['authentication', 'password-reset', 'security', 'report', 'student-invitation'], index: true },
  subject: { type: String, default: '', maxlength: 200 },
  message: { type: String, default: '', maxlength: 10000 },
  payload: { type: mongoose.Schema.Types.Mixed, default: {} },
  relatedUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null, index: true },
  status: { type: String, enum: ['pending', 'sending', 'sent', 'failed', 'expired'], default: 'pending', index: true },
  attempts: { type: Number, default: 0, min: 0 },
  nextAttemptAt: { type: Date, default: Date.now, index: true },
  expiresAt: { type: Date, default: null },
  lastAttemptAt: { type: Date, default: null },
  sentAt: { type: Date, default: null },
  lastError: { type: String, default: '', maxlength: 500 },
}, { timestamps: true });

emailOutboxSchema.index({ status: 1, nextAttemptAt: 1 });
emailOutboxSchema.index({ relatedUserId: 1, template: 1, createdAt: -1 });

module.exports = mongoose.model('EmailOutbox', emailOutboxSchema);
