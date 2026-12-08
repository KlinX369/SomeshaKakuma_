const mongoose = require('mongoose');

const reservationSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  bookId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Book', required: true, index: true },
  userId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },

  status: {
    type: String,
    enum: ['Pending', 'Fulfilled', 'Declined', 'Cancelled', 'Expired'],
    default: 'Pending',
    index: true,
  },

  reservedAt:  { type: Date, default: Date.now },
  fulfilledAt: { type: Date, default: null },
  fulfilledBorrowingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Borrowing', default: null },
  cancelledAt: { type: Date, default: null },
  cancelReason: { type: String, default: '', maxlength: 500 },
  decisionBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  decidedAt: { type: Date, default: null },
  decisionNote: { type: String, default: '', maxlength: 500 },

  notes: { type: String, default: '', maxlength: 500 },
}, { timestamps: true });

reservationSchema.index({ schoolId: 1, bookId: 1, status: 1, reservedAt: 1 });

module.exports = mongoose.model('Reservation', reservationSchema);