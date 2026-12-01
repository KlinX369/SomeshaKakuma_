const mongoose = require('mongoose');

const attachmentSchema = new mongoose.Schema({
  fileKey: { type: String, required: true, match: /^[a-f0-9]{32}$/ },
  fileName: { type: String, required: true, maxlength: 255 },
  mimeType: { type: String, required: true, maxlength: 100 },
  size: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
}, { _id: false });

const discussionCommentSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  postId: { type: mongoose.Schema.Types.ObjectId, ref: 'DiscussionPost', required: true, index: true },
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  body: { type: String, required: true, trim: true, maxlength: 3000 },
  attachments: { type: [attachmentSchema], default: [] },
}, { timestamps: true });

discussionCommentSchema.index({ postId: 1, createdAt: 1 });

module.exports = mongoose.model('DiscussionComment', discussionCommentSchema);
