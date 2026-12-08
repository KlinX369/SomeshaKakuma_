const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  recipientRole: {
    type: String,
    enum: ['student', 'instructor', 'sch-admin', 'academic'],
    default: 'student',
    index: true,
  },
  type: {
    type: String,
    enum: [
      'material_posted',
      'assignment_posted',
      'topic_published',
      'assignment_submitted',
      'assignment_graded',
      'library_request_decision',
      'org_announcement',      // NEW
      'school_announcement',   // NEW
    ],
    required: true,
    index: true,
  },
  title: { type: String, required: true, maxlength: 200 },
  message: { type: String, default: '', maxlength: 500 },
  relatedId: { type: mongoose.Schema.Types.ObjectId, default: null },
  classSubjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'ClassSubject', default: null, index: true },
  link: { type: String, default: '' },
  isRead: { type: Boolean, default: false, index: true },
  readAt: { type: Date, default: null },
}, { timestamps: true });

notificationSchema.index({ recipientId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);