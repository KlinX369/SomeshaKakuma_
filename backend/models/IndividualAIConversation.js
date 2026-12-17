const mongoose = require('mongoose');

const individualAIConversationSchema = new mongoose.Schema({
  learnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformCourse', default: null, index: true },
  title: { type: String, required: true, trim: true, maxlength: 80 },
  lastMessageAt: { type: Date, default: Date.now, index: true },
}, { timestamps: true });

individualAIConversationSchema.index({ learnerId: 1, courseId: 1, lastMessageAt: -1 });

module.exports = mongoose.model('IndividualAIConversation', individualAIConversationSchema);
