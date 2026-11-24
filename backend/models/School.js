const mongoose = require('mongoose');

const schoolSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, unique: true, required: true },
  address: { type: String, default: '' },
  logo: { type: String, default: '' },
  phone: { type: String, default: '' },
  orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null, index: true }, // ← was required: true
  // NEW: real email domain for auto-generated student usernames
  // e.g. "riversidehigh.ac.ke" → janedoe2026001@riversidehigh.ac.ke
  emailDomain: { type: String, default: '', trim: true, lowercase: true, maxlength: 120 },
}, { timestamps: true });

module.exports = mongoose.model('School', schoolSchema);