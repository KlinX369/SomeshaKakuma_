const mongoose = require('mongoose');

const platformCourseTaxonomyOptionSchema = new mongoose.Schema({
  type: { type: String, enum: ['category', 'level'], required: true },
  value: { type: String, required: true, trim: true, maxlength: 120 },
  normalizedValue: { type: String, required: true, lowercase: true, trim: true, maxlength: 120 },
  isActive: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
}, { timestamps: true });

platformCourseTaxonomyOptionSchema.index({ type: 1, normalizedValue: 1 }, { unique: true });
platformCourseTaxonomyOptionSchema.index({ type: 1, isActive: 1, value: 1 });

module.exports = mongoose.model('PlatformCourseTaxonomyOption', platformCourseTaxonomyOptionSchema);