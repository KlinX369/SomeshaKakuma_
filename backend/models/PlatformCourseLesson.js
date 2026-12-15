const mongoose = require('mongoose');

const platformCourseLessonSchema = new mongoose.Schema({
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformCourse', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  description: { type: String, default: '', trim: true, maxlength: 2000 },
  kind: { type: String, enum: ['pdf', 'image', 'video', 'text', 'link'], required: true },
  filePath: { type: String, default: '', select: false },
  storageProvider: { type: String, enum: ['', 'local'], default: '', select: false },
  storageKey: { type: String, default: '', maxlength: 512, select: false },
  fileName: { type: String, default: '', maxlength: 255 },
  mimeType: { type: String, default: '', maxlength: 120 },
  externalUrl: { type: String, default: '', maxlength: 2048 },
  textContent: { type: String, default: '', maxlength: 50000 },
  completionQuestion: { type: String, default: '', trim: true, maxlength: 1000 },
  completionAnswerHash: { type: String, default: '', select: false },
  completionAnswerSalt: { type: String, default: '', select: false },
  chapterTitle: { type: String, default: 'Course introduction', trim: true, maxlength: 120 },
  chapterOrderIndex: { type: Number, default: 0, min: 0 },
  subtopicTitle: { type: String, default: '', trim: true, maxlength: 120 },
  orderIndex: { type: Number, default: 0, min: 0 },
  sourceReferences: [{
    sourceId: { type: String, required: true },
    globalPage: { type: Number, required: true, min: 1 },
    sourcePage: { type: Number, required: true, min: 1 },
  }],
  generationItemId: { type: String, select: false, unique: true, sparse: true },
  isPublished: { type: Boolean, default: true, index: true },
}, { timestamps: true });

platformCourseLessonSchema.index({ courseId: 1, orderIndex: 1 });
platformCourseLessonSchema.index({ courseId: 1, isPublished: 1, chapterOrderIndex: 1, orderIndex: 1 });

module.exports = mongoose.model('PlatformCourseLesson', platformCourseLessonSchema);
