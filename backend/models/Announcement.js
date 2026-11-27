const mongoose = require('mongoose');

const announcementSchema = new mongoose.Schema({
  // Existing
  title: { type: String, required: true, trim: true, maxlength: 200 },
  content: { type: String, required: true, trim: true, maxlength: 5000 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', default: null, index: true },
  targetSchools: [{ type: mongoose.Schema.Types.ObjectId, ref: 'School' }],
  attachments: [{
    url: { type: String, required: true },
    fileName: { type: String, required: true },
    mimeType: { type: String, default: '' },
    size: { type: Number, default: 0 },
  }],
  priority: { type: String, enum: ['normal', 'high', 'urgent'], default: 'normal' },

  // NEW: lifecycle
  status: {
    type: String,
    enum: ['draft', 'scheduled', 'live', 'expired', 'archived'],
    default: 'live',
    index: true,
  },
  publishAt: { type: Date, default: null, index: true },
  publishedAt: { type: Date, default: null },
  expiresAt: { type: Date, default: null, index: true },
  archivedAt: { type: Date, default: null },

  // NEW: audience targeting (school-scoped)
  audience: {
    type: {
      type: String,
      enum: ['all', 'roles', 'classes', 'streams', 'individuals'],
      default: 'all',
    },
    roles: [{ type: String }],
    classIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Class' }],
    streamIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ClassStream' }],
    userIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Staff' }],
  },

  // NEW: delivery channels
  channels: {
    inApp: { type: Boolean, default: true },
    email: { type: Boolean, default: false },
    sms: { type: Boolean, default: false },
  },

  // NEW: read receipts
  readBy: [{
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff' },
    readAt: { type: Date, default: Date.now },
  }],
}, { timestamps: true });

announcementSchema.index({ orgId: 1, schoolId: 1, createdAt: -1 });
announcementSchema.index({ schoolId: 1, status: 1, publishAt: -1 });

module.exports = mongoose.model('Announcement', announcementSchema);