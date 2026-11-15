const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  classId: { type: String, required: true },
  date: { type: Date, required: true, index: true },
  instructorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  records: [{
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
    status: { type: String, enum: ['Present', 'Absent', 'Excused'], required: true }
  }]
}, { timestamps: true });

// Ensure one attendance record per class per day
attendanceSchema.index({ schoolId: 1, classId: 1, date: 1 }, { unique: true });

module.exports = mongoose.model('Attendance', attendanceSchema);