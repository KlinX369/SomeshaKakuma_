const mongoose = require('mongoose');

const subjectSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, trim: true }, // e.g., MAT, ENG
}, { timestamps: true });

// Ensure subject names are unique per school
subjectSchema.index({ schoolId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Subject', subjectSchema);