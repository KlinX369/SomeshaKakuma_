const mongoose = require('mongoose');

const learningProgressSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  classSubjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'ClassSubject', required: true, index: true },
  topicId: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', required: true, index: true },
  materialId: { type: mongoose.Schema.Types.ObjectId, ref: 'Material', default: null, index: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  resourceType: {
    type: String,
    enum: ['document', 'image', 'video', 'link', 'summary', 'flashcards', 'transcript', 'assignment', 'chapter'],
    required: true,
  },
  resourceKey: { type: String, required: true, maxlength: 256 },
  percent: { type: Number, required: true, min: 0, max: 100, default: 0 },
  completed: { type: Boolean, default: false, index: true },
  positionSeconds: { type: Number, default: 0, min: 0 },
  lastActivityAt: { type: Date, default: Date.now, index: true },
}, { timestamps: true });

learningProgressSchema.index(
  { studentId: 1, topicId: 1, resourceType: 1, resourceKey: 1 },
  { unique: true }
);
learningProgressSchema.index({ studentId: 1, schoolId: 1, classSubjectId: 1 });

module.exports = mongoose.model('LearningProgress', learningProgressSchema);
