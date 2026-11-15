const mongoose = require('mongoose');

const curriculumSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  stream: { type: String, required: true }, // e.g., "Form 3"
  subject: { type: String, required: true },
  topic: { type: String, required: true },
  status: { type: String, enum: ['Pending', 'In Progress', 'Completed'], default: 'Pending' },
  instructorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff' }
}, { timestamps: true });

module.exports = mongoose.model('Curriculum', curriculumSchema);