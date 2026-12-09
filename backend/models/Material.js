const mongoose = require('mongoose');

const materialSchema = new mongoose.Schema({
  schoolId:     { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  topicId:      { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', required: true, index: true },
  instructorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  kind:         { type: String, enum: ['video', 'image', 'document', 'link'], required: true },
  title:        { type: String, required: true, trim: true, maxlength: 200 },
  description:  { type: String, default: '', maxlength: 1000 },
  fileUrl:      { type: String, default: '', maxlength: 2048 },
  textContent:  { type: String, default: '', maxlength: 60000 },
  externalUrl:  { type: String, default: '', maxlength: 2048 },
  fileName:     { type: String, default: '', maxlength: 255 },
  fileSize:     { type: Number, default: 0 },
  mimeType:     { type: String, default: '', maxlength: 120 },
  thumbnailUrl: { type: String, default: '', maxlength: 2048 },
  discussionEnabled: { type: Boolean, default: false },
  ragStatus: { type: String, enum: ['pending', 'indexing', 'ready', 'failed'], default: 'pending', index: true },
  ragError: { type: String, default: '', maxlength: 500 },
  ragIndexedAt: { type: Date, default: null },
  aiSummary: { type: String, default: '', maxlength: 4000 },
  aiMnemonics: { type: [String], default: [] },
  transcript: { type: String, default: '', maxlength: 100000 },
  flashcards: {
    type: [{
      question: { type: String, required: true, maxlength: 500 },
      answer: { type: String, required: true, maxlength: 1000 },
    }],
    default: [],
  },
  orderIndex:   { type: Number, default: 0, index: true },
}, { timestamps: true });

materialSchema.index({ schoolId: 1, topicId: 1, orderIndex: 1 });

module.exports = mongoose.model('Material', materialSchema);