const mongoose = require('mongoose');

const platformCourseActiveTimeSchema = new mongoose.Schema({
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformCourse', required: true },
  learnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  activeSeconds: { type: Number, required: true, min: 0, max: 28800, default: 0 },
  sessions: [{
    sessionId: { type: String, required: true, maxlength: 80 },
    activeSeconds: { type: Number, required: true, min: 0, max: 28800, default: 0 },
    lastHeartbeatAt: { type: Date, default: null },
    heartbeatIds: [{ type: String, required: true, maxlength: 80 }],
  }],
}, { timestamps: true });

platformCourseActiveTimeSchema.index(
  { courseId: 1, learnerId: 1, dateKey: 1 },
  { unique: true }
);
platformCourseActiveTimeSchema.index({ courseId: 1, dateKey: 1 });
platformCourseActiveTimeSchema.index({ learnerId: 1, dateKey: 1 });

module.exports = mongoose.model('PlatformCourseActiveTime', platformCourseActiveTimeSchema);
