const mongoose = require('mongoose');

const discussionSpaceSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  classSubjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'ClassSubject', required: true, index: true },
  scopeType: { type: String, enum: ['subject', 'material', 'assignment'], required: true },
  scopeId: { type: mongoose.Schema.Types.ObjectId, required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
}, { timestamps: true });

discussionSpaceSchema.index(
  { schoolId: 1, classSubjectId: 1, scopeType: 1, scopeId: 1 },
  { unique: true }
);

module.exports = mongoose.model('DiscussionSpace', discussionSpaceSchema);
