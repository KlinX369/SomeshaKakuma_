const mongoose = require('mongoose');

const platformCourseActivitySchema = new mongoose.Schema({
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformCourse', required: true },
  learnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  eventType: { type: String, enum: ['visit', 'lesson_completed', 'assignment_graded'], required: true },
  eventKey: { type: String, required: true, maxlength: 240 },
  dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  xpEarned: { type: Number, min: 0, default: 0 },
}, { timestamps: true });

platformCourseActivitySchema.index(
  { courseId: 1, learnerId: 1, eventKey: 1 },
  { unique: true }
);
platformCourseActivitySchema.index({ courseId: 1, dateKey: 1, xpEarned: -1 });
platformCourseActivitySchema.index({ learnerId: 1, courseId: 1, dateKey: 1, eventType: 1 });

module.exports = mongoose.model('PlatformCourseActivity', platformCourseActivitySchema);
