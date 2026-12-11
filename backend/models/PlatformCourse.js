const mongoose = require('mongoose');

const platformCourseSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, match: /^[A-Z0-9]{8}$/ },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  description: { type: String, default: '', trim: true, maxlength: 5000 },
  thumbnailUrl: { type: String, default: '', trim: true, maxlength: 2048 },
  category: { type: String, default: '', trim: true, maxlength: 120 },
  level: { type: String, default: 'Beginner', trim: true, maxlength: 80 },
  status: { type: String, enum: ['draft', 'published', 'archived'], default: 'draft', index: true },
  certificateFee: { type: Number, min: 1, max: 150000, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  generationDraftId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformCourseGenerationDraft', select: false, unique: true, sparse: true },
  publishedAt: { type: Date, default: null },
}, { timestamps: true });

platformCourseSchema.index({ status: 1, category: 1, createdAt: -1 });

module.exports = mongoose.model('PlatformCourse', platformCourseSchema);
