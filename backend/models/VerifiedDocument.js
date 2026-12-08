const mongoose = require('mongoose');

const verifiedDocumentSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  issuerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  documentType: {
    type: String,
    enum: ['report_card', 'invoice', 'receipt', 'certificate', 'official_letter', 'other'],
    required: true,
    index: true,
  },
  verificationCodeHash: { type: String, required: true, unique: true, select: false },
  verificationCodeVersion: { type: Number, default: 1, index: true },
  snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
  signature: { type: String, required: true, select: false },
  status: { type: String, enum: ['active', 'revoked'], default: 'active', index: true },
  issuedAt: { type: Date, required: true, default: Date.now, index: true },
  revokedAt: { type: Date, default: null },
  revokedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  revocationReason: { type: String, default: '', maxlength: 500 },
}, { timestamps: true });

verifiedDocumentSchema.index({ schoolId: 1, createdAt: -1 });

module.exports = mongoose.model('VerifiedDocument', verifiedDocumentSchema);
