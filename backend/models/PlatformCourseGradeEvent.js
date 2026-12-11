const mongoose = require('mongoose');

const platformCourseGradeEventSchema = new mongoose.Schema({
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformCourse', required: true, index: true },
  learnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  assignmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformCourseAssignment', required: true },
  assignmentTitle: { type: String, required: true, maxlength: 200 },
  score: { type: Number, required: true, min: 0 },
  maxScore: { type: Number, required: true, min: 1 },
  gradedAt: { type: Date, required: true },
  dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
}, { timestamps: false });

platformCourseGradeEventSchema.index({ courseId: 1, dateKey: 1 });
platformCourseGradeEventSchema.index({ courseId: 1, learnerId: 1, dateKey: 1 });
platformCourseGradeEventSchema.index({ learnerId: 1, gradedAt: -1 });

module.exports = mongoose.model('PlatformCourseGradeEvent', platformCourseGradeEventSchema);
