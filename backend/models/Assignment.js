const mongoose = require('mongoose');

const attachmentSchema = new mongoose.Schema({
  fileUrl:  String,
  fileName: String,
  fileSize: Number,
  mimeType: String,
}, { _id: false });

const questionOptionSchema = new mongoose.Schema({
  text:      { type: String, required: true, trim: true, maxlength: 500 },
  isCorrect: { type: Boolean, default: false },
}, { _id: false });

const questionSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['short_answer', 'long_answer', 'single_choice', 'multiple_choice', 'fill_in_blank'],
    required: true,
  },
  text:         { type: String, required: true, trim: true, maxlength: 2000 },
  points:       { type: Number, default: 1, min: 0 },
  options:      { type: [questionOptionSchema], default: [] },
  blankAnswers: { type: [String], default: [] },
  orderIndex:   { type: Number, default: 0 },
}, { _id: true });

const assignmentSchema = new mongoose.Schema({
  schoolId:       { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  topicId:        { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', required: true, index: true },
  instructorId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  title:          { type: String, required: true, trim: true, maxlength: 200 },
  instructions:   { type: String, default: '', maxlength: 5000 },
  attachments:    { type: [attachmentSchema], default: [] },
  questions:      { type: [questionSchema], default: [] },
  dueDate:        { type: Date, default: null, index: true },
  maxScore:       { type: Number, default: 100, min: 0 },
  submissionType: { type: String, enum: ['file', 'text', 'either'], default: 'either' },
  isPublished:    { type: Boolean, default: true, index: true },
  discussionEnabled: { type: Boolean, default: false },
  orderIndex:     { type: Number, default: 0, index: true },
}, { timestamps: true });

assignmentSchema.index({ schoolId: 1, topicId: 1, orderIndex: 1 });

module.exports = mongoose.model('Assignment', assignmentSchema);