const mongoose = require('mongoose');

const payrollRecordSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  periodStart: { type: Date, required: true },
  periodEnd: { type: Date, required: true },
  amount: { type: Number, required: true, min: 0 },
  notes: { type: String, default: '', trim: true, maxlength: 500 },
  status: { type: String, enum: ['pending', 'approved', 'paid'], default: 'pending', index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  approvedAt: { type: Date, default: null },
  paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  paidAt: { type: Date, default: null },
}, { timestamps: true });

payrollRecordSchema.index(
  { schoolId: 1, staffId: 1, periodStart: 1, periodEnd: 1 },
  { unique: true }
);
payrollRecordSchema.index({ schoolId: 1, status: 1, periodStart: -1 });

module.exports = mongoose.model('PayrollRecord', payrollRecordSchema);
