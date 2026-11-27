const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  type: { type: String, enum: ['Fee', 'Expense', 'Payroll', 'Charge'], required: true },
  amount: { type: Number, required: true },
  method: { type: String, enum: ['Cash', 'M-Pesa', 'Bank Transfer', 'Charge'], default: 'M-Pesa' },
  description: { type: String, required: true },
  receiptNo: { type: String, unique: true, required: true },
  date: { type: Date, default: Date.now },
  status: { type: String, enum: ['Completed', 'Pending', 'Failed'], default: 'Completed' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff' },

  // NEW: link back to the underlying Payment (for M-Pesa drill-down)
  paymentId:          { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', default: null, index: true },
  mpesaReceiptNumber: { type: String, default: '' },
}, { timestamps: true });

module.exports = mongoose.model('Transaction', transactionSchema);