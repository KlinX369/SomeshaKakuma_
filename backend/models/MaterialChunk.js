const mongoose = require('mongoose');

const materialChunkSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  classSubjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'ClassSubject', required: true, index: true },
  topicId: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', required: true, index: true },
  materialId: { type: mongoose.Schema.Types.ObjectId, ref: 'Material', required: true, index: true },
  chunkIndex: { type: Number, required: true, min: 0 },
  page: { type: Number, default: null, min: 1 },
  text: { type: String, required: true, maxlength: 12000 },
  embedding: { type: [Number], required: true },
}, { timestamps: true });

materialChunkSchema.index({ materialId: 1, chunkIndex: 1 }, { unique: true });

module.exports = mongoose.model('MaterialChunk', materialChunkSchema);
