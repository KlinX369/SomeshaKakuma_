const mongoose = require('mongoose');

const borrowingSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  bookId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Book', required: true, index: true },
  userId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },

  borrowDate: { type: Date, default: Date.now },
  dueDate:    { type: Date, required: true },
  returnDate: { type: Date, default: null },

  status: {
    type: String,
    enum: ['Borrowed', 'Overdue', 'Returned', 'Lost'],
    default: 'Borrowed',
    index: true,
  },

  fineAmount: { type: Number, default: 0, min: 0 },

  // NEW: fine lifecycle
  fineWaived: { type: Boolean, default: false, index: true },
  fineWaivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  fineWaivedAt: { type: Date, default: null },
  fineWaiverReason: { type: String, default: '', maxlength: 500 },

  // NEW: charge-to-fees bridge
  chargedToFees: { type: Boolean, default: false, index: true },
  chargedTransactionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Transaction', default: null },

  // NEW: audit
  issuedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'Staff' },
  returnedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff' },
  notes:      { type: String, default: '', maxlength: 1000 },
}, { timestamps: true });

borrowingSchema.index({ schoolId: 1, status: 1, dueDate: 1 });
borrowingSchema.index({ schoolId: 1, userId: 1, createdAt: -1 });
borrowingSchema.index({ schoolId: 1, bookId: 1, status: 1 });

module.exports = mongoose.model('Borrowing', borrowingSchema);