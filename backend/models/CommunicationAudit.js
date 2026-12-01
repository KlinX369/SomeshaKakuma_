const mongoose = require('mongoose');

const communicationAuditSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  action: { type: String, enum: ['monitor_list', 'monitor_read', 'monitor_close', 'monitor_delete'], required: true },
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChatConversation', default: null, index: true },
  reason: { type: String, required: true, trim: true, maxlength: 500 },
  requestId: { type: String, default: '', maxlength: 40 },
}, { timestamps: true });

communicationAuditSchema.index({ schoolId: 1, createdAt: -1 });

module.exports = mongoose.model('CommunicationAudit', communicationAuditSchema);
