// models/Library.js
const mongoose = require('mongoose');
const Book = require('./Book');
const Borrowing = require('./Borrowing');
const Reservation = require('./Reservation');

const readingClubSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  name: { type: String, required: true, trim: true },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Staff' }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff' }
}, { timestamps: true });

/* =========================================================
   EXPORTS
   ========================================================= */
const ReadingClub = mongoose.models.ReadingClub || mongoose.model('ReadingClub', readingClubSchema);

module.exports = {
  Book,
  Borrowing,
  Reservation,
  ReadingClub
};