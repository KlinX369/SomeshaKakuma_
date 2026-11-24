// models/Submission.js
const mongoose = require('mongoose');

const submissionFileSchema = new mongoose.Schema({
  fileUrl: { type: String, required: true, maxlength: 2048 },
  fileName: { type: String, default: '', maxlength: 255 },
  fileSize: { type: Number, default: 0, min: 0 },
  mimeType: { type: String, default: '', maxlength: 120 },
}, { _id: false });

const submissionSchema = new mongoose.Schema({
  schoolId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'School',
    required: true,
    index: true,
  },
  assignmentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Assignment',
    required: true,
    index: true,
  },
  topicId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Topic',
    required: true,
    index: true,
  },
  studentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Staff',
    required: true,
    index: true,
  },

  textAnswer: {
    type: String,
    default: '',
    maxlength: 10000,
  },
  files: {
    type: [submissionFileSchema],
    default: [],
  },

  status: {
    type: String,
    enum: ['submitted', 'graded'],
    default: 'submitted',
    index: true,
  },

  score: {
    type: Number,
    default: null,
    min: 0,
  },
  feedback: {
    type: String,
    default: '',
    maxlength: 5000,
  },

  submittedAt: {
    type: Date,
    default: Date.now,
  },
  gradedAt: {
    type: Date,
    default: null,
  },
  gradedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Staff',
    default: null,
  },
}, { timestamps: true });

// One submission per student for each assignment.
// A future student submission endpoint can update this record for resubmissions.
submissionSchema.index(
  { schoolId: 1, assignmentId: 1, studentId: 1 },
  { unique: true }
);

module.exports = mongoose.model('Submission', submissionSchema);