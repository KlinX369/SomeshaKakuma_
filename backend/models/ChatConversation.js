const mongoose = require('mongoose');

const chatConversationSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  classSubjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'ClassSubject', required: true, index: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  instructorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  isClosed: { type: Boolean, default: false, index: true },
  lastMessageAt: { type: Date, default: Date.now, index: true },
}, { timestamps: true });

chatConversationSchema.index(
  { schoolId: 1, classSubjectId: 1, studentId: 1, instructorId: 1 },
  { unique: true }
);

module.exports = mongoose.model('ChatConversation', chatConversationSchema);
