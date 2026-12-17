const mongoose = require('mongoose');

const citationSchema = new mongoose.Schema({
  title: { type: String, required: true, maxlength: 300 },
  reference: { type: String, required: true, maxlength: 80 },
}, { _id: false });

const individualAIMessageSchema = new mongoose.Schema({
  conversationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'IndividualAIConversation',
    required: true,
    index: true,
  },
  learnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  role: { type: String, enum: ['user', 'assistant'], required: true },
  content: { type: String, required: true, maxlength: 10000 },
  citations: { type: [citationSchema], default: [] },
}, { timestamps: true });

individualAIMessageSchema.index({ conversationId: 1, createdAt: 1 });

module.exports = mongoose.model('IndividualAIMessage', individualAIMessageSchema);
