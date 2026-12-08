const mongoose = require('mongoose');

const platformCourseCertificateSchema = new mongoose.Schema({
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformCourse', required: true, index: true },
  learnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  paymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformCoursePayment', required: true },
  verificationCodeHash: { type: String, required: true, unique: true, select: false },
  verificationCodeEncrypted: { type: String, required: true, select: false },
  signature: { type: String, required: true, select: false },
  snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
  status: { type: String, enum: ['active', 'revoked'], default: 'active', index: true },
  issuedAt: { type: Date, required: true, default: Date.now },
}, { timestamps: true });

platformCourseCertificateSchema.index({ courseId: 1, learnerId: 1 }, { unique: true });

module.exports = mongoose.model('PlatformCourseCertificate', platformCourseCertificateSchema);
