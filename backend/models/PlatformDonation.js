const mongoose = require('mongoose');

const platformDonationSchema = new mongoose.Schema({
  donorName: { type: String, required: true, trim: true, maxlength: 120 },
  donorEmail: { type: String, lowercase: true, trim: true, maxlength: 254, default: '' },
  phone: { type: String, required: true, match: /^254\d{9}$/ },
  amount: { type: Number, required: true, min: 1, max: 150000 },
  amountReceived: { type: Number, default: null, min: 0 },
  currency: { type: String, enum: ['KES'], default: 'KES', required: true },
  status: {
    type: String,
    enum: ['payment_pending', 'payment_failed', 'payment_review', 'confirmed'],
    default: 'payment_pending',
    index: true,
  },
  paymentStatus: {
    type: String,
    enum: ['pending', 'success', 'failed', 'review'],
    default: 'pending',
    index: true,
  },
  checkoutRequestId: { type: String, default: undefined, unique: true, sparse: true },
  merchantRequestId: { type: String, default: '' },
  mpesaReceiptNumber: { type: String, default: '' },
  paymentResultCode: { type: String, default: '' },
  paymentResultDescription: { type: String, default: '' },
  paidAt: { type: Date, default: null },
  callbackTokenHash: { type: String, select: false },
  statusTokenHash: { type: String, select: false },
  statusTokenExpiresAt: { type: Date, default: null, select: false },
  rawCallback: { type: mongoose.Schema.Types.Mixed, default: null, select: false },
}, { timestamps: true });

platformDonationSchema.index({ status: 1, createdAt: -1 });
platformDonationSchema.index({ statusTokenHash: 1 }, { sparse: true });

module.exports = mongoose.model('PlatformDonation', platformDonationSchema);
