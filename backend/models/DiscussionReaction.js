const mongoose = require('mongoose');

const discussionReactionSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  postId: { type: mongoose.Schema.Types.ObjectId, ref: 'DiscussionPost', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  reaction: { type: String, enum: ['like', 'dislike'], required: true },
}, { timestamps: true });

discussionReactionSchema.index({ postId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.model('DiscussionReaction', discussionReactionSchema);
