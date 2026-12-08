const mongoose = require('mongoose');

const submissionFileSchema = new mongoose.Schema({
  fileUrl:  String,
  fileName: String,
  fileSize: Number,
  mimeType: String,
}, { _id: false });

const answerSchema = new mongoose.Schema({
  questionId: { type: mongoose.Schema.Types.ObjectId, required: true },
  textAnswer: { type: String, default: '', maxlength: 20000 },
  textAnswers: { type: [String], default: [] },
  selectedOptionIndexes: { type: [Number], default: [] },
}, { _id: false });

const submissionSchema = new mongoose.Schema({
  schoolId:     { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  assignmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assignment', required: true, index: true },
  studentId:    { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  submittedAt:  { type: Date, default: Date.now },
  textAnswer:   { type: String, default: '', maxlength: 20000 },
  files:        { type: [submissionFileSchema], default: [] },
  answers:      { type: [answerSchema], default: [] },
  status:       { type: String, enum: ['submitted', 'graded', 'returned'], default: 'submitted', index: true },
  score:        { type: Number, default: null },
  feedback:     { type: String, default: '', maxlength: 5000 },
  gradedBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  gradedAt:     { type: Date, default: null },
}, { timestamps: true });

submissionSchema.index({ assignmentId: 1, studentId: 1 }, { unique: true });

module.exports = mongoose.model('AssignmentSubmission', submissionSchema);