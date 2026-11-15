// models/Library.js
const mongoose = require('mongoose');

/* =========================================================
   1. BOOK SCHEMA
   ========================================================= */
const bookSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  title: { type: String, required: true, trim: true },
  author: { type: String, default: 'Unknown', trim: true },
  isbn: { type: String, default: '', trim: true },
  category: { type: String, default: 'General', trim: true },
  totalCopies: { type: Number, default: 1, min: 1 },
  availableCopies: { type: Number, default: 1, min: 0 },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff' }
}, { timestamps: true });

/* =========================================================
   2. BORROWING SCHEMA
   ========================================================= */
const borrowingSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  bookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Book', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  borrowDate: { type: Date, default: Date.now },
  dueDate: { type: Date, required: true },
  returnDate: { type: Date, default: null },
  status: { 
    type: String, 
    enum: ['Borrowed', 'Returned', 'Overdue'], 
    default: 'Borrowed' 
  },
  fineAmount: { type: Number, default: 0 } // NEW: For overdue fines
}, { timestamps: true });

/* =========================================================
   3. RESERVATION SCHEMA
   ========================================================= */
const reservationSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  bookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Book', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  reservedAt: { type: Date, default: Date.now },
  status: { 
    type: String, 
    enum: ['Pending', 'Fulfilled', 'Cancelled'], 
    default: 'Pending' 
  }
}, { timestamps: true });

/* =========================================================
   4. READING CLUB SCHEMA
   ========================================================= */
const readingClubSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  name: { type: String, required: true, trim: true },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Staff' }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff' }
}, { timestamps: true });

/* =========================================================
   EXPORTS
   ========================================================= */
const Book = mongoose.model('Book', bookSchema);
const Borrowing = mongoose.model('Borrowing', borrowingSchema);
const Reservation = mongoose.model('Reservation', reservationSchema);
const ReadingClub = mongoose.model('ReadingClub', readingClubSchema);

module.exports = {
  Book,
  Borrowing,
  Reservation,
  ReadingClub
};