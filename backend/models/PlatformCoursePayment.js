const mongoose = require('mongoose');

const platformCoursePaymentSchema = new mongoose.Schema({
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformCourse', required: true, index: true },
  learnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  amount: { type: Number, required: true, min: 1, max: 150000 },
  phone: { type: String, required: true, match: /^254\d{9}$/ },
  checkoutRequestId: { type: String, default: undefined, unique: true, sparse: true },
  merchantRequestId: { type: String, default: '' },
  callbackTokenHash: { type: String, required: true, select: false },
  status: { type: String, enum: ['pending', 'success', 'failed', 'review'], default: 'pending', index: true },
  mpesaReceiptNumber: { type: String, default: '' },
  paymentResultCode: { type: String, default: '' },
  paymentResultDescription: { type: String, default: '' },
  rawCallback: { type: mongoose.Schema.Types.Mixed, default: null, select: false },
  paidAt: { type: Date, default: null },
}, { timestamps: true });

platformCoursePaymentSchema.index({ statusTokenHash: 1 }, { sparse: true });
platformCoursePaymentSchema.index({ learnerId: 1, courseId: 1, createdAt: -1 });

module.exports = mongoose.model('PlatformCoursePayment', platformCoursePaymentSchema);
