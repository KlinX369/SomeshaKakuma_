const mongoose = require('mongoose');

const readingClubSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, default: '', maxlength: 1000 },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Staff' }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff' },
  isActive: { type: Boolean, default: true, index: true },
}, { timestamps: true });

module.exports = mongoose.model('ReadingClub', readingClubSchema);