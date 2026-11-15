const mongoose = require('mongoose');

const classSubjectSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  classStreamId: { type: mongoose.Schema.Types.ObjectId, ref: 'ClassStream', required: true, index: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
  instructorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  isMandatory: { type: Boolean, default: true },
}, { timestamps: true });

classSubjectSchema.index({ schoolId: 1, classStreamId: 1, subjectId: 1 }, { unique: true });

module.exports = mongoose.model('ClassSubject', classSubjectSchema);