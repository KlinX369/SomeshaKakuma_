const mongoose = require('mongoose');

const materialSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  // NEW: Links directly to the Class + Subject + Instructor
  classSubjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'ClassSubject', required: true },
  instructorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  title: { type: String, required: true },
  fileUrl: { type: String, required: true },
  fileName: { type: String, required: true },
}, { timestamps: true });

module.exports = mongoose.model('Material', materialSchema);