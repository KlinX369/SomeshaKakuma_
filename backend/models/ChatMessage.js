const mongoose = require('mongoose');

const attachmentSchema = new mongoose.Schema({
  fileKey: { type: String, required: true, match: /^[a-f0-9]{32}$/ },
  fileName: { type: String, required: true, maxlength: 255 },
  mimeType: { type: String, required: true, maxlength: 100 },
  size: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
}, { _id: false });

const chatMessageSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChatConversation', required: true, index: true },
  senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  replyTo: { type: mongoose.Schema.Types.ObjectId, ref: 'ChatMessage', default: null },
  body: { type: String, default: '', trim: true, maxlength: 5000 },
  attachments: { type: [attachmentSchema], default: [] },
  deletedAt: { type: Date, default: null },
}, { timestamps: true });

chatMessageSchema.index({ conversationId: 1, createdAt: -1 });

module.exports = mongoose.model('ChatMessage', chatMessageSchema);
