const mongoose = require('mongoose');

const platformCourseAssignmentSchema = new mongoose.Schema({
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformCourse', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  instructions: { type: String, default: '', trim: true, maxlength: 10000 },
  gradingCriteria: { type: String, default: '', trim: true, maxlength: 5000 },
  answerKey: { type: String, default: '', trim: true, maxlength: 10000, select: false },
  chapterTitle: { type: String, default: 'Course introduction', trim: true, maxlength: 120 },
  chapterOrderIndex: { type: Number, default: 0, min: 0 },
  subtopicTitle: { type: String, default: '', trim: true, maxlength: 120 },
  isRequired: { type: Boolean, default: true, index: true },
  sourceReferences: [{
    sourceId: { type: String, required: true },
    globalPage: { type: Number, required: true, min: 1 },
    sourcePage: { type: Number, required: true, min: 1 },
  }],
  generationItemId: { type: String, select: false, unique: true, sparse: true },
  maxScore: { type: Number, required: true, min: 1, max: 100000 },
  passMark: { type: Number, required: true, min: 0, max: 100000 },
  orderIndex: { type: Number, default: 0, min: 0 },
  isPublished: { type: Boolean, default: true, index: true },
}, { timestamps: true });

platformCourseAssignmentSchema.index({ courseId: 1, orderIndex: 1 });
platformCourseAssignmentSchema.index({ courseId: 1, isPublished: 1, chapterOrderIndex: 1, orderIndex: 1 });

module.exports = mongoose.model('PlatformCourseAssignment', platformCourseAssignmentSchema);
