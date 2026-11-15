const mongoose = require('mongoose');

const resultSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  examId: { type: mongoose.Schema.Types.ObjectId, ref: 'Exam', required: true, index: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  marksObtained: { type: Number, required: true },
  grade: { type: String, required: true }, // Computed on save (A, B, C, D, E)
  points: { type: Number, required: true, default: 0 },
}, { timestamps: true });

module.exports = mongoose.model('Result', resultSchema);