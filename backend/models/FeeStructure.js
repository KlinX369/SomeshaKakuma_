const mongoose = require('mongoose');

const lineItemSchema = new mongoose.Schema({
  category: {
    type: String,
    enum: ['school-fee', 'remedial', 'other'],
    required: true,
  },
  label:   { type: String, required: true, trim: true, maxlength: 120 },
  amount:  { type: Number, required: true, min: 0 },
  mandatory: { type: Boolean, default: true },
}, { _id: true });

const feeStructureSchema = new mongoose.Schema({
  schoolId:     { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  academicYear: { type: String, required: true, trim: true, maxlength: 20 },  // "2026"
  term: {
    type: String,
    enum: ['Term 1', 'Term 2', 'Term 3'],
    required: true,
  },
  classId:  { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true, index: true },
  streamId: { type: mongoose.Schema.Types.ObjectId, ref: 'ClassStream', default: null, index: true },

  lineItems: { type: [lineItemSchema], default: [] },
  totalAmount: { type: Number, default: 0, min: 0 },

  isActive:    { type: Boolean, default: true, index: true },
  activatedAt: { type: Date, default: Date.now },

  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff' },
}, { timestamps: true });

// Recompute totalAmount from lineItems
feeStructureSchema.pre('save', function (next) {
  this.totalAmount = (this.lineItems || []).reduce((s, i) => s + Number(i.amount || 0), 0);
  next();
});

// Only one ACTIVE structure per (school, year, term, class, stream-or-null)
feeStructureSchema.index(
  { schoolId: 1, academicYear: 1, term: 1, classId: 1, streamId: 1 },
  { unique: true, partialFilterExpression: { isActive: true } }
);

module.exports = mongoose.model('FeeStructure', feeStructureSchema);