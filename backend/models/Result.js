const mongoose = require('mongoose');

const resultSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  examId: { type: mongoose.Schema.Types.ObjectId, ref: 'Exam', required: true, index: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true, index: true },
  classStreamId: { type: mongoose.Schema.Types.ObjectId, ref: 'ClassStream', required: true, index: true },
  instructorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  
  marksObtained: { type: Number, required: true },
  grade: { type: String, required: true },
  points: { type: Number, required: true, default: 0 },

  // AUDIT TRAIL for security
  auditTrail: [{
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff' },
    oldMarks: Number,
    newMarks: Number,
    reason: { type: String, required: true },
    timestamp: { type: Date, default: Date.now }
  }]
}, { timestamps: true });

// Ensure one mark per student per subject per exam
resultSchema.index({ schoolId: 1, examId: 1, studentId: 1, subjectId: 1 }, { unique: true });

module.exports = mongoose.model('Result', resultSchema);