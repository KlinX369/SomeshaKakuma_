const mongoose = require('mongoose');

const platformFinanceAccountSchema = new mongoose.Schema({
  _id: { type: String, default: 'primary' },
  currency: { type: String, enum: ['KES'], default: 'KES', required: true },
  availableBalance: { type: Number, min: 0, default: 0 },
  reservedBalance: { type: Number, min: 0, default: 0 },
  totalReceived: { type: Number, min: 0, default: 0 },
  totalWithdrawn: { type: Number, min: 0, default: 0 },
}, { timestamps: true });

module.exports = mongoose.model('PlatformFinanceAccount', platformFinanceAccountSchema);
