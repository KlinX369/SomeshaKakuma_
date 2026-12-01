const mongoose = require('mongoose');

const paymentMethods = ['Cash', 'M-Pesa', 'Bank Transfer'];

const financeSettingsSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, unique: true },
  receiptPrefix: { type: String, default: 'RCP', trim: true, uppercase: true, minlength: 2, maxlength: 8 },
  paymentMethods: {
    type: [{ type: String, enum: paymentMethods }],
    default: () => [...paymentMethods],
  },
  defaultPaymentMethod: { type: String, enum: paymentMethods, default: 'M-Pesa' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
}, { timestamps: true });

module.exports = mongoose.model('FinanceSettings', financeSettingsSchema);
