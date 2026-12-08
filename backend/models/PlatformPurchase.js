const mongoose = require('mongoose');

const platformPurchaseSchema = new mongoose.Schema({
  tenantType: { type: String, enum: ['institution', 'organization'], required: true, index: true },
  schoolName: { type: String, trim: true, maxlength: 200, default: '' },
  schoolCode: { type: String, uppercase: true, trim: true, maxlength: 40, default: '' },
  schoolAddress: { type: String, trim: true, maxlength: 500, default: '' },
  organizationName: { type: String, trim: true, maxlength: 200, default: '' },
  organizationAddress: { type: String, trim: true, maxlength: 500, default: '' },
  adminName: { type: String, required: true, trim: true, maxlength: 120 },
  adminEmail: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
  phone: { type: String, required: true, match: /^254\d{9}$/ },
  amount: { type: Number, required: true, min: 1, max: 150000 },
  amountReceived: { type: Number, default: null, min: 0 },
  currency: { type: String, enum: ['KES'], default: 'KES', required: true },
  billingPeriod: { type: String, enum: ['monthly', 'yearly', 'annual', 'lifetime'], default: 'yearly', required: true },
  source: { type: String, enum: ['public', 'admin'], required: true },
  paymentMethod: { type: String, enum: ['mpesa', 'manual'], required: true },
  paymentStatus: {
    type: String,
    enum: ['pending', 'success', 'failed', 'review', 'manual_review', 'manual_verified'],
    default: 'pending',
    index: true,
  },
  status: {
    type: String,
    enum: [
      'payment_pending',
      'payment_failed',
      'payment_review',
      'awaiting_payment_verification',
      'pending_approval',
      'provisioning',
      'approved',
      'rejected',
    ],
    default: 'payment_pending',
    index: true,
  },
  checkoutRequestId: { type: String, default: undefined, unique: true, sparse: true },
  merchantRequestId: { type: String, default: '' },
  mpesaReceiptNumber: { type: String, default: '' },
  paymentResultCode: { type: String, default: '' },
  paymentResultDescription: { type: String, default: '' },
  paymentVerifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  paymentVerifiedAt: { type: Date, default: null },
  paymentReference: { type: String, trim: true, maxlength: 120, default: '' },
  paidAt: { type: Date, default: null },
  rawCallback: { type: mongoose.Schema.Types.Mixed, default: null, select: false },
  callbackTokenHash: { type: String, select: false },
  statusTokenHash: { type: String, select: false },
  statusTokenExpiresAt: { type: Date, default: null, select: false },
  retryCount: { type: Number, default: 0, min: 0 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  approvedAt: { type: Date, default: null },
  licenseExpiresAt: { type: Date, default: null },
  licenseId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformLicense', default: null },
  organizationAdminId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', default: null },
  schoolAdminId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  credentialEmailStatus: { type: String, enum: ['not_sent', 'sent', 'failed'], default: 'not_sent' },
}, { timestamps: true });

platformPurchaseSchema.index({ status: 1, createdAt: -1 });
platformPurchaseSchema.index({ adminEmail: 1, status: 1 });
platformPurchaseSchema.index({ statusTokenHash: 1 }, { sparse: true });

module.exports = mongoose.model('PlatformPurchase', platformPurchaseSchema);
