const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  // Legacy string — kept for backward compat with old records
  classId: { type: String, default: '' },
  // NEW: proper stream reference (class attendance & subject attendance)
  streamId: { type: mongoose.Schema.Types.ObjectId, ref: 'ClassStream', default: null, index: true },
  // NEW: subject reference (null = class-level attendance, set = subject attendance)
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null, index: true },
  date: { type: Date, required: true, index: true },
  instructorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  records: [{
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
    status: { type: String, enum: ['Present', 'Absent', 'Excused', 'Late'], required: true }
  }]
}, { timestamps: true });

// Unique per { school, stream, date, subject }. Applies only to NEW records (streamId set).
// Legacy records with `streamId: null` are not part of this index.
attendanceSchema.index(
  { schoolId: 1, streamId: 1, date: 1, subjectId: 1 },
  { unique: true, partialFilterExpression: { streamId: { $type: 'objectId' } } }
);
attendanceSchema.index({ schoolId: 1, 'records.studentId': 1 });

module.exports = mongoose.model('Attendance', attendanceSchema);