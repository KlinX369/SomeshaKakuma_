const mongoose = require('mongoose');

const platformWithdrawalSchema = new mongoose.Schema({
  amount: { type: Number, required: true, min: 1 },
  currency: { type: String, enum: ['KES'], default: 'KES', required: true },
  payeeName: { type: String, required: true, trim: true, maxlength: 120 },
  payoutMethod: { type: String, enum: ['mpesa', 'bank'], required: true },
  payoutDestination: { type: String, required: true, trim: true, maxlength: 120 },
  reason: { type: String, required: true, trim: true, maxlength: 500 },
  status: { type: String, enum: ['requested', 'paid', 'rejected'], default: 'requested', index: true },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  paidAt: { type: Date, default: null },
  payoutReference: { type: String, trim: true, maxlength: 120, default: '' },
  rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  rejectedAt: { type: Date, default: null },
  rejectionReason: { type: String, trim: true, maxlength: 500, default: '' },
}, { timestamps: true });

platformWithdrawalSchema.index({ createdAt: -1 });

module.exports = mongoose.model('PlatformWithdrawal', platformWithdrawalSchema);
