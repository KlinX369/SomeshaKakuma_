const mongoose = require('mongoose');

const platformCourseAssignmentSubmissionSchema = new mongoose.Schema({
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformCourse', required: true, index: true },
  assignmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformCourseAssignment', required: true, index: true },
  learnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  answer: { type: String, required: true, trim: true, maxlength: 20000 },
  status: { type: String, enum: ['submitted', 'review', 'graded'], default: 'submitted', index: true },
  score: { type: Number, default: null, min: 0 },
  feedback: { type: String, default: '', maxlength: 5000 },
  gradingMethod: { type: String, enum: ['ai', 'manual', 'needs_review'], default: 'manual' },
  gradingModel: { type: String, default: '', maxlength: 120 },
  gradingChunkCount: { type: Number, default: 0, min: 0 },
  submittedAt: { type: Date, default: Date.now },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  reviewedAt: { type: Date, default: null },
}, { timestamps: true });

platformCourseAssignmentSubmissionSchema.index({ assignmentId: 1, learnerId: 1 }, { unique: true });
platformCourseAssignmentSubmissionSchema.index({ courseId: 1, status: 1, submittedAt: 1 });
platformCourseAssignmentSubmissionSchema.index({ courseId: 1, learnerId: 1, submittedAt: -1 });

module.exports = mongoose.model('PlatformCourseAssignmentSubmission', platformCourseAssignmentSubmissionSchema);
