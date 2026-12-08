const mongoose = require('mongoose');

const topicSchema = new mongoose.Schema({
  schoolId:       { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  classSubjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'ClassSubject', required: true, index: true },
  instructorId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  title:          { type: String, required: true, trim: true, maxlength: 120 },
  description:    { type: String, default: '', maxlength: 1000 },
  kind:           { type: String, enum: ['chapter', 'subtopic'], default: 'subtopic', index: true },
  parentTopicId:  { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', default: null, index: true },
  learningObjective: { type: String, default: '', maxlength: 1000 },
  orderIndex:     { type: Number, default: 0, index: true },
  isPublished:    { type: Boolean, default: false, index: true },
}, { timestamps: true });

topicSchema.index({ schoolId: 1, classSubjectId: 1, instructorId: 1, orderIndex: 1 });

module.exports = mongoose.model('Topic', topicSchema);