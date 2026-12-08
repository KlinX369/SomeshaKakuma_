const mongoose = require('mongoose');

const platformLicenseSchema = new mongoose.Schema({
  tenantType: { type: String, enum: ['institution', 'organization'], required: true },
  tenantId: { type: mongoose.Schema.Types.ObjectId, required: true },
  status: { type: String, enum: ['active', 'frozen'], default: 'active', index: true },
  billingPeriod: { type: String, enum: ['monthly', 'yearly', 'lifetime'], default: 'lifetime' },
  currency: { type: String, enum: ['KES'], default: 'KES', required: true },
  startsAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, default: null, index: true },
  isComplimentary: { type: Boolean, default: false },
  frozenAt: { type: Date, default: null },
  frozenBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  freezeReason: { type: String, trim: true, maxlength: 500, default: '' },
  lastPaymentAt: { type: Date, default: null },
  lastPaymentReference: { type: String, trim: true, maxlength: 120, default: '' },
  lastPaymentAmount: { type: Number, min: 0, default: 0 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
}, { timestamps: true });

platformLicenseSchema.index({ tenantType: 1, tenantId: 1 }, { unique: true });
platformLicenseSchema.index({ status: 1, expiresAt: 1 });

module.exports = mongoose.model('PlatformLicense', platformLicenseSchema);
