const mongoose = require('mongoose');

const platformTransactionSchema = new mongoose.Schema({
  idempotencyKey: { type: String, required: true, unique: true },
  direction: { type: String, enum: ['credit', 'debit'], required: true },
  category: { type: String, enum: ['subscription_payment', 'donation', 'course_certificate', 'withdrawal'], required: true },
  amount: { type: Number, required: true, min: 1 },
  currency: { type: String, enum: ['KES'], default: 'KES', required: true },
  reference: { type: String, required: true, trim: true, maxlength: 120 },
  providerReference: { type: String, trim: true, maxlength: 120, default: undefined },
  counterpartyName: { type: String, required: true, trim: true, maxlength: 120 },
  counterpartyEmail: { type: String, lowercase: true, trim: true, maxlength: 254, default: '' },
  description: { type: String, required: true, trim: true, maxlength: 300 },
  purchaseId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformPurchase', default: null },
  donationId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformDonation', default: null },
  courseCertificatePaymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformCoursePayment', default: null },
  withdrawalId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformWithdrawal', default: null },
  licenseId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformLicense', default: null },
  tenantType: { type: String, enum: ['institution', 'organization', null], default: null },
  tenantId: { type: mongoose.Schema.Types.ObjectId, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  occurredAt: { type: Date, default: Date.now, required: true },
}, { timestamps: true });

platformTransactionSchema.index({ occurredAt: -1 });
platformTransactionSchema.index(
  { providerReference: 1 },
  { unique: true, sparse: true }
);

module.exports = mongoose.model('PlatformTransaction', platformTransactionSchema);
