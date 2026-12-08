const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  amount: { type: Number, required: true },
  phone: { type: String, required: true },
  purpose: { type: String, default: 'Fees' },

  merchantRequestId: { type: String, default: '' },
  checkoutRequestId: { type: String, default: '', index: true },
  mpesaReceiptNumber: { type: String, default: '' },

  status: {
    type: String,
    enum: ['pending', 'success', 'failed', 'cancelled', 'review'],
    default: 'pending',
    index: true,
  },
  resultCode: { type: String, default: '' },
  resultDesc: { type: String, default: '' },
  callbackTokenHash: { type: String, default: undefined, select: false },

  paidAt: { type: Date, default: null },
  rawCallback: { type: mongoose.Schema.Types.Mixed, default: null },

  // NEW: freeze fee context at payment time so historical receipts
  // never drift when an admin edits a FeeStructure later.
  feeSnapshot: {
    academicYear: { type: String, default: '' },
    term:         { type: String, default: '' },
    expectedTotal: { type: Number, default: 0 },
    paidBeforeThisPayment: { type: Number, default: 0 },
  },
}, { timestamps: true });

paymentSchema.index({ schoolId: 1, studentId: 1, createdAt: -1 });

module.exports = mongoose.model('Payment', paymentSchema);