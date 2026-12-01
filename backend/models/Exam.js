const mongoose = require('mongoose');

const examSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  title: { type: String, required: true },            // "Term 1 Final Exams"
  academicYear: { type: String, required: true },     // "2025"
  term: { type: String, required: true },             // "Term 1"

  // NEW: Distinguishes admin-owned vs instructor-owned exams.
  // Master = school-wide, published by admin. Class = owned by a class, publishable by instructor.
  type: { type: String, enum: ['Class', 'Master'], default: 'Master', required: true, index: true },

  // NEW: The exact streams this exam covers. This is what the matrix iterates over.
  classStreams: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ClassStream', index: true }],

  // Kept for backward compatibility; populated from classStreams if you want class-level reporting.
  classes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Class' }],

  maxMarks: { type: Number, default: 100, min: 0 },
  date: { type: Date, required: true },

  status: { type: String, enum: ['Draft', 'Published'], default: 'Draft', index: true },
  publishedAt: { type: Date, default: null },
  publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },

  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true }
}, { timestamps: true });

examSchema.index({ schoolId: 1, type: 1, status: 1 });
examSchema.index({ schoolId: 1, classStreams: 1 });

module.exports = mongoose.model('Exam', examSchema);