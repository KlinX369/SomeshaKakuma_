const mongoose = require('mongoose');

const invoiceLineItemSchema = new mongoose.Schema({
  category: { type: String, enum: ['school-fee', 'remedial', 'other'], required: true },
  label: { type: String, required: true, trim: true, maxlength: 120 },
  amount: { type: Number, required: true, min: 0 },
}, { _id: false });

const invoiceSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  invoiceNo: { type: String, required: true, trim: true, maxlength: 40 },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true, index: true },
  streamId: { type: mongoose.Schema.Types.ObjectId, ref: 'ClassStream', default: null, index: true },
  academicYear: { type: String, required: true, trim: true, maxlength: 20 },
  term: { type: String, enum: ['Term 1', 'Term 2', 'Term 3'], required: true },
  lineItems: { type: [invoiceLineItemSchema], required: true },
  totalAmount: { type: Number, required: true, min: 0 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
}, { timestamps: true });

invoiceSchema.index(
  { schoolId: 1, studentId: 1, academicYear: 1, term: 1 },
  { unique: true }
);
invoiceSchema.index({ schoolId: 1, classId: 1, academicYear: 1, term: 1 });
invoiceSchema.index({ schoolId: 1, invoiceNo: 1 }, { unique: true });

module.exports = mongoose.model('Invoice', invoiceSchema);
