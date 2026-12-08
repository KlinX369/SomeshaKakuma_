const mongoose = require('mongoose');

const platformCourseEnrollmentSchema = new mongoose.Schema({
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformCourse', required: true, index: true },
  learnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  completedLessonIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'PlatformCourseLesson' }],
  status: { type: String, enum: ['enrolled', 'completed'], default: 'enrolled', index: true },
  enrolledAt: { type: Date, default: Date.now },
  completedAt: { type: Date, default: null },
}, { timestamps: true });

platformCourseEnrollmentSchema.index({ courseId: 1, learnerId: 1 }, { unique: true });
platformCourseEnrollmentSchema.index({ learnerId: 1, status: 1, updatedAt: -1 });

module.exports = mongoose.model('PlatformCourseEnrollment', platformCourseEnrollmentSchema);
