const mongoose = require('mongoose');

const platformPricingSchema = new mongoose.Schema({
  key: { type: String, enum: ['default'], default: 'default', unique: true },
  currency: { type: String, enum: ['KES'], default: 'KES', required: true },
  institutionMonthlyPrice: { type: Number, min: 1, default: null },
  institutionAnnualPrice: { type: Number, min: 1, default: null },
  institutionLifetimePrice: { type: Number, min: 1, default: null },
  organizationMonthlyPrice: { type: Number, min: 1, default: null },
  organizationAnnualPrice: { type: Number, min: 1, default: null },
  organizationLifetimePrice: { type: Number, min: 1, default: null },
  isActive: { type: Boolean, default: false },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
}, { timestamps: true });

module.exports = mongoose.model('PlatformPricing', platformPricingSchema);
