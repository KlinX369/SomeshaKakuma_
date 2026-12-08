const mongoose = require('mongoose');

const trustedDeviceSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  tokenHash: { type: String, required: true, unique: true, select: false },
  deviceName: { type: String, default: 'Unknown device', maxlength: 255 },
  lastUsedAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
}, { timestamps: true });

trustedDeviceSchema.index({ userId: 1, expiresAt: 1 });

module.exports = mongoose.model('TrustedDevice', trustedDeviceSchema);
