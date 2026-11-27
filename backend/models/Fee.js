const mongoose = require('mongoose');

const feeSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  academicYear: { type: String, default: '' },
  term: { type: String, default: '' },
  totalAmount: { type: Number, default: 0, min: 0 },
  currency: { type: String, default: 'KES' },
  notes: { type: String, default: '' },
}, { timestamps: true });

feeSchema.index({ schoolId: 1, studentId: 1 }, { unique: true });

module.exports = mongoose.model('Fee', feeSchema);