const mongoose = require('mongoose');

const platformFeedbackReportSchema = new mongoose.Schema({
  reporterId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  reporterName: { type: String, required: true, maxlength: 120 },
  reporterEmail: { type: String, required: true, maxlength: 254 },
  reporterRole: { type: String, required: true, maxlength: 40 },
  category: {
    type: String,
    enum: ['bug', 'crash', 'access', 'content', 'billing', 'suggestion', 'other'],
    required: true,
    index: true,
  },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, required: true, trim: true, maxlength: 5000 },
  impact: { type: String, enum: ['low', 'normal', 'high'], default: 'normal' },
  pageUrl: { type: String, default: '', maxlength: 500 },
  userAgent: { type: String, default: '', maxlength: 500 },
  status: {
    type: String,
    enum: ['open', 'in_review', 'resolved', 'closed'],
    default: 'open',
  },
  adminNote: { type: String, default: '', maxlength: 3000 },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  reviewedAt: { type: Date, default: null },
}, { timestamps: true });

platformFeedbackReportSchema.index({ status: 1, createdAt: -1 });
platformFeedbackReportSchema.index({ reporterId: 1, createdAt: -1 });

module.exports = mongoose.model('PlatformFeedbackReport', platformFeedbackReportSchema);
