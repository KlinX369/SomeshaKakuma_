const mongoose = require('mongoose');

const examSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  title: { type: String, required: true },
  stream: { type: String, required: true }, // e.g., "Form 3"
  subject: { type: String, required: true },
  type: { type: String, enum: ['Master', 'Class'], default: 'Master' }, // Master = Admin, Class = Teacher
  date: { type: Date, required: true },
  maxMarks: { type: Number, default: 100 },
  status: { type: String, enum: ['Scheduled', 'Grading', 'Published'], default: 'Scheduled' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true }
}, { timestamps: true });

module.exports = mongoose.model('Exam', examSchema);