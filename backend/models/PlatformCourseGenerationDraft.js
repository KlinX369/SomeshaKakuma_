const mongoose = require('mongoose');

const sourceSchema = new mongoose.Schema({
  sourceId: { type: String, required: true },
  fileName: { type: String, required: true, maxlength: 255 },
  mimeType: {
    type: String,
    required: true,
    enum: [
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'text/plain',
      'text/markdown',
      'text/csv',
      'application/csv',
      'application/vnd.ms-excel',
      'application/x-csv',
      'video/mp4',
      'video/webm',
      'video/quicktime',
      'video/x-matroska',
      'video/x-msvideo',
      'video/mpeg',
      'video/3gpp',
      'audio/mpeg',
      'audio/wav',
      'audio/x-wav',
      'audio/mp4',
      'audio/x-m4a',
      'audio/aac',
      'audio/ogg',
      'audio/flac',
      'audio/webm',
    ],
  },
  fileSize: { type: Number, required: true, min: 1 },
  pageCount: { type: Number, default: 0, min: 0 },
  filePath: { type: String, required: true, select: false },
}, { _id: false });

const sourcePageSchema = new mongoose.Schema({
  globalPage: { type: Number, required: true, min: 1 },
  sourceId: { type: String, required: true },
  sourcePage: { type: Number, required: true, min: 1 },
  text: { type: String, default: '', maxlength: 50000 },
  readable: { type: Boolean, default: false },
  warning: { type: String, default: '', maxlength: 500 },
}, { _id: false });

const chapterSchema = new mongoose.Schema({
  chapterId: { type: String, required: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  pageStart: { type: Number, required: true, min: 1 },
  pageEnd: { type: Number, required: true, min: 1 },
  included: { type: Boolean, default: true },
  assignmentCount: { type: Number, default: 1, min: 0, max: 5 },
  difficulty: { type: String, enum: ['Beginner', 'Intermediate', 'Advanced'], default: 'Beginner' },
  orderIndex: { type: Number, default: 0, min: 0, max: 30 },
}, { _id: false });

const sourceReferenceSchema = new mongoose.Schema({
  sourceId: { type: String, required: true },
  globalPage: { type: Number, required: true, min: 1 },
  sourcePage: { type: Number, required: true, min: 1 },
}, { _id: false });

const generatedLessonSchema = new mongoose.Schema({
  itemId: { type: String, required: true },
  chapterId: { type: String, required: true },
  title: { type: String, required: true, maxlength: 200 },
  description: { type: String, default: '', maxlength: 2000 },
  textContent: { type: String, required: true, maxlength: 50000 },
  completionQuestion: { type: String, required: true, maxlength: 1000 },
  completionAnswer: { type: String, required: true, maxlength: 200 },
  sourceReferences: { type: [sourceReferenceSchema], default: [] },
}, { _id: false });

const generatedAssignmentSchema = new mongoose.Schema({
  itemId: { type: String, required: true },
  chapterId: { type: String, required: true },
  title: { type: String, required: true, maxlength: 200 },
  instructions: { type: String, default: '', maxlength: 10000 },
  gradingCriteria: { type: String, required: true, maxlength: 5000 },
  answerKey: { type: String, required: true, maxlength: 10000 },
  maxScore: { type: Number, default: 100, min: 1, max: 100000 },
  passMark: { type: Number, default: 50, min: 0, max: 100000 },
  isRequired: { type: Boolean, default: true },
  sourceReferences: { type: [sourceReferenceSchema], default: [] },
}, { _id: false });

const platformCourseGenerationDraftSchema = new mongoose.Schema({
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  status: {
    type: String,
    enum: ['analyzing', 'outline_ready', 'generating', 'review_ready', 'failed', 'committing', 'committed'],
    default: 'analyzing',
    index: true,
  },
  generationChapterId: { type: String, default: '', maxlength: 100 },
  progressMessage: { type: String, default: '', maxlength: 300 },
  errorMessage: { type: String, default: '', maxlength: 1000 },
  metadata: {
    title: { type: String, default: '', maxlength: 200 },
    description: { type: String, default: '', maxlength: 5000 },
    category: { type: String, default: '', maxlength: 120 },
    level: { type: String, default: 'Beginner', maxlength: 80 },
    certificateFee: { type: Number, min: 1, max: 150000, required: true },
  },
  suggestedMetadata: {
    title: { type: String, default: '', maxlength: 200 },
    description: { type: String, default: '', maxlength: 5000 },
    category: { type: String, default: '', maxlength: 120 },
    level: { type: String, default: '', maxlength: 80 },
  },
  sources: { type: [sourceSchema], default: [] },
  sourcePages: { type: [sourcePageSchema], default: [], select: false },
  chapters: { type: [chapterSchema], default: [] },
  generatedLessons: { type: [generatedLessonSchema], default: [] },
  generatedAssignments: { type: [generatedAssignmentSchema], default: [] },
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformCourse', default: null },
}, { timestamps: true });

platformCourseGenerationDraftSchema.index({ createdBy: 1, updatedAt: -1 });

module.exports = mongoose.model('PlatformCourseGenerationDraft', platformCourseGenerationDraftSchema);
