const mongoose = require('mongoose');

const schoolSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, unique: true, required: true },
  address: { type: String, default: '' },
  logo: { type: String, default: '' },
  phone: { type: String, default: '' },
  orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true }, // Required now
}, { timestamps: true });

module.exports = mongoose.model('School', schoolSchema);