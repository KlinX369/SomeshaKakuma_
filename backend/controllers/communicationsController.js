const fs = require('fs');
const path = require('path');
const Staff = require('../models/Schema');
const ClassSubject = require('../models/ClassSubject');
const Topic = require('../models/Topic');
const Material = require('../models/Material');
const Assignment = require('../models/Assignment');
const DiscussionSpace = require('../models/DiscussionSpace');
const DiscussionPost = require('../models/DiscussionPost');
const DiscussionComment = require('../models/DiscussionComment');
const DiscussionReaction = require('../models/DiscussionReaction');
const ChatConversation = require('../models/ChatConversation');
const ChatMessage = require('../models/ChatMessage');
const CommunicationAudit = require('../models/CommunicationAudit');
const { PRIVATE_UPLOAD_ROOT, formats } = require('../middleware/communicationUpload');
const {
  assertObjectId,
  assertClassSubjectAccess,
  assertDiscussionSpaceAccess,
  assertConversationAccess,
  getStudentClassSubjectIds,
  fail,
} = require('../services/classSubjectAccess');

const cleanText = (value, max) => String(value || '').trim().slice(0, max);
const schoolIdOf = (user) => {
  if (!user?.schoolId) throw fail(403, 'Your account is not assigned to a school.');
  return user.schoolId;
};
const formatAttachment = (file) => ({
  fileKey: path.basename(file.filename, path.extname(file.filename)),
  fileName: cleanText(path.basename(file.originalname || 'attachment'), 255) || 'attachment',
  mimeType: file.mimetype,
  size: file.size,
});
const attachmentUrl = (attachment) => ({
  ...attachment,
  url: `/api/communications/attachments/${attachment.fileKey}`,
});
const safeDeleteFiles = (files = []) => files.forEach((file) => {
  fs.promises.unlink(file.path).catch((error) => console.error('[COMMUNICATION UPLOAD CLEANUP]', error.message));
});

async function validateFiles(files = []) {
  for (const file of files) {
    const extension = path.extname(file.filename).toLowerCase();
    const expectedMime = formats[extension];
    const descriptor = await fs.promises.open(file.path, 'r');
    let header;
    try {
      const buffer = Buffer.alloc(Math.min(file.size, 4096));
      const { bytesRead } = await descriptor.read(buffer, 0, buffer.length, 0);
      header = buffer.subarray(0, bytesRead);
    } finally {
      await descriptor.close();
    }

    let valid = expectedMime === file.mimetype;
    if (expectedMime === 'application/pdf') valid = valid && header.subarray(0, 5).toString() === '%PDF-';
    if (expectedMime === 'image/png') valid = valid && header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    if (expectedMime === 'image/jpeg') valid = valid && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    if (expectedMime === 'image/webp') valid = valid && header.subarray(0, 4).toString() === 'RIFF' && header.subarray(8, 12).toString() === 'WEBP';
    if (expectedMime === 'text/plain' || expectedMime === 'text/markdown') {
      valid = valid && !header.includes(0);
    }
    if (!valid) throw fail(400, `The attachment "${path.basename(file.originalname)}" does not match its declared file type.`);
  }
}

async function getScope(user, classSubjectId, scopeType, scopeId) {
  const schoolId = schoolIdOf(user);
  const classSubject = await assertClassSubjectAccess(user, classSubjectId);
  if (scopeType === 'subject') {
    if (String(scopeId) !== String(classSubjectId)) throw fail(400, 'Subject discussion scope is invalid.');
    return { schoolId, classSubjectId: classSubject._id, scopeType, scopeId: classSubject._id };
  }
  if (!['material', 'assignment'].includes(scopeType)) throw fail(400, 'Invalid discussion scope.');
  assertObjectId(scopeId, 'Content ID');
  if (scopeType === 'material') {
    const material = await Material.findOne({ _id: scopeId, schoolId, discussionEnabled: true }).lean();
    const topic = material && await Topic.findOne({
      _id: material.topicId,
      schoolId,
      classSubjectId,
      isPublished: true,
    }).lean();
    if (!material || !topic) throw fail(404, 'This content does not have an active discussion.');
  } else {
    const assignment = await Assignment.findOne({
      _id: scopeId,
      schoolId,
      discussionEnabled: true,
      isPublished: true,
    }).lean();
    const topic = assignment && await Topic.findOne({
      _id: assignment.topicId,
      schoolId,
      classSubjectId,
      isPublished: true,
    }).lean();
    if (!assignment || !topic) throw fail(404, 'This content does not have an active discussion.');
  }
  return { schoolId, classSubjectId, scopeType, scopeId };
}

async function ensureSpace(scope, createdBy) {
  return DiscussionSpace.findOneAndUpdate(
    scope,
    { $setOnInsert: { ...scope, createdBy } },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
  );
}

async function requireSafeguarding(req) {
  if (!req.user.schoolId) throw fail(403, 'A school-scoped account is required.');
  if (req.user.role === 'sch-admin' || req.user.role === 'system-admin') return;
  const officer = await Staff.exists({
    _id: req.user._id,
    schoolId: req.user.schoolId,
    safeguardingOfficer: true,
    isActive: true,
  });
  if (!officer) throw fail(403, 'Safeguarding access is required.');
}

function requireReason(req) {
  const reason = cleanText(req.query.reason || req.body?.reason, 500);
  if (reason.length < 10) throw fail(400, 'Provide a monitoring reason of at least 10 characters.');
  return reason;
}

async function auditMonitoring(req, action, conversationId = null, reason = requireReason(req)) {
  await CommunicationAudit.create({
    schoolId: req.user.schoolId,
    actorId: req.user._id,
    action,
    conversationId,
    reason,
    requestId: String(req.id || '').slice(0, 40),
  });
}

exports.listContexts = async (req, res) => {
  try {
    const schoolId = schoolIdOf(req.user);
    const ids = req.user.role === 'student'
      ? await getStudentClassSubjectIds(req.user)
      : await Topic.distinct('classSubjectId', {
        schoolId,
        instructorId: req.user._id,
        isPublished: true,
      });
    const assigned = req.user.role === 'student' ? [] : await ClassSubject.find({
      schoolId,
      instructorId: req.user._id,
    }).distinct('_id');
    const classSubjectIds = [...new Set([...ids, ...assigned].map(String))];
    const contexts = await ClassSubject.find({
      _id: { $in: classSubjectIds },
      schoolId,
    }).populate({
      path: 'subjectId',
      select: 'name code',
    }).populate({
      path: 'classStreamId',
      select: 'name classId',
      populate: { path: 'classId', select: 'name' },
    }).lean();
    return res.json({ contexts });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to load subjects.' });
  }
};

exports.listDiscussions = async (req, res) => {
  try {
    const classSubjectId = String(req.query.classSubjectId || '');
    await assertClassSubjectAccess(req.user, classSubjectId);
    const schoolId = schoolIdOf(req.user);
    const topics = await Topic.find({ schoolId, classSubjectId, isPublished: true }).select('_id').lean();
    const topicIds = topics.map((topic) => topic._id);
    const [materials, assignments] = await Promise.all([
      Material.find({ schoolId, topicId: { $in: topicIds }, discussionEnabled: true }).select('_id title topicId').lean(),
      Assignment.find({ schoolId, topicId: { $in: topicIds }, discussionEnabled: true, isPublished: true }).select('_id title topicId').lean(),
    ]);
    return res.json({
      scopes: [
        { scopeType: 'subject', scopeId: classSubjectId, title: 'Subject forum' },
        ...materials.map((item) => ({ scopeType: 'material', scopeId: String(item._id), title: item.title })),
        ...assignments.map((item) => ({ scopeType: 'assignment', scopeId: String(item._id), title: item.title })),
      ],
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to load discussions.' });
  }
};

exports.listPosts = async (req, res) => {
  try {
    const { classSubjectId, scopeType, scopeId } = req.query;
    const scope = await getScope(req.user, classSubjectId, scopeType, scopeId);
    const space = await ensureSpace(scope, req.user._id);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 30));
    const posts = await DiscussionPost.find({ schoolId: scope.schoolId, spaceId: space._id })
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('authorId', 'name role photoUrl')
      .lean();
    const postIds = posts.map((post) => post._id);
    const [comments, reactions] = await Promise.all([
      DiscussionComment.find({ schoolId: scope.schoolId, postId: { $in: postIds } })
        .sort({ createdAt: 1 })
        .populate('authorId', 'name role photoUrl')
        .lean(),
      DiscussionReaction.find({ schoolId: scope.schoolId, postId: { $in: postIds } }).lean(),
    ]);
    const commentsByPost = new Map();
    comments.forEach((comment) => {
      const key = String(comment.postId);
      if (!commentsByPost.has(key)) commentsByPost.set(key, []);
      commentsByPost.get(key).push({
        ...comment,
        attachments: comment.attachments.map(attachmentUrl),
      });
    });
    const reactionsByPost = new Map();
    reactions.forEach((reaction) => {
      const item = reactionsByPost.get(String(reaction.postId)) || { likes: 0, dislikes: 0, mine: null };
      if (reaction.reaction === 'like') item.likes += 1;
      else item.dislikes += 1;
      if (String(reaction.userId) === String(req.user._id)) item.mine = reaction.reaction;
      reactionsByPost.set(String(reaction.postId), item);
    });
    return res.json({
      posts: posts.map((post) => ({
        ...post,
        attachments: post.attachments.map(attachmentUrl),
        comments: commentsByPost.get(String(post._id)) || [],
        reactions: reactionsByPost.get(String(post._id)) || { likes: 0, dislikes: 0, mine: null },
      })),
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to load posts.' });
  }
};

exports.createPost = async (req, res) => {
  try {
    const files = req.files || [];
    try { await validateFiles(files); } catch (error) { safeDeleteFiles(files); throw error; }
    const body = cleanText(req.body.body, 5000);
    if (!body && !files.length) {
      safeDeleteFiles(files);
      return res.status(400).json({ message: 'Write a post or attach a file.' });
    }
    const scope = await getScope(
      req.user,
      req.body.classSubjectId,
      req.body.scopeType,
      req.body.scopeId
    );
    const space = await ensureSpace(scope, req.user._id);
    const post = await DiscussionPost.create({
      schoolId: scope.schoolId,
      spaceId: space._id,
      authorId: req.user._id,
      body,
      attachments: files.map(formatAttachment),
    });
    await post.populate('authorId', 'name role photoUrl');
    return res.status(201).json({
      post: {
        ...post.toObject(),
        attachments: post.attachments.map(attachmentUrl),
        comments: [],
        reactions: { likes: 0, dislikes: 0, mine: null },
      },
    });
  } catch (error) {
    if (req.files?.length) safeDeleteFiles(req.files);
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to create post.' });
  }
};

exports.createComment = async (req, res) => {
  try {
    const files = req.files || [];
    try { await validateFiles(files); } catch (error) { safeDeleteFiles(files); throw error; }
    const body = cleanText(req.body.body, 3000);
    if (!body && !files.length) {
      safeDeleteFiles(files);
      return res.status(400).json({ message: 'Write a reply or attach a file.' });
    }
    assertObjectId(req.params.postId, 'Post ID');
    const post = await DiscussionPost.findOne({ _id: req.params.postId, schoolId: schoolIdOf(req.user) }).lean();
    if (!post) throw fail(404, 'Discussion post not found.');
    const space = await DiscussionSpace.findOne({ _id: post.spaceId, schoolId: req.user.schoolId }).lean();
    await assertDiscussionSpaceAccess(req.user, space);
    const comment = await DiscussionComment.create({
      schoolId: req.user.schoolId,
      postId: post._id,
      authorId: req.user._id,
      body,
      attachments: files.map(formatAttachment),
    });
    await comment.populate('authorId', 'name role photoUrl');
    return res.status(201).json({
      comment: { ...comment.toObject(), attachments: comment.attachments.map(attachmentUrl) },
    });
  } catch (error) {
    if (req.files?.length) safeDeleteFiles(req.files);
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to reply.' });
  }
};

exports.reactToPost = async (req, res) => {
  try {
    const reaction = req.body?.reaction;
    if (!['like', 'dislike', null].includes(reaction)) {
      return res.status(400).json({ message: 'Reaction must be like, dislike, or null.' });
    }
    assertObjectId(req.params.postId, 'Post ID');
    const post = await DiscussionPost.findOne({ _id: req.params.postId, schoolId: schoolIdOf(req.user) }).lean();
    if (!post) throw fail(404, 'Discussion post not found.');
    const space = await DiscussionSpace.findOne({ _id: post.spaceId, schoolId: req.user.schoolId }).lean();
    await assertDiscussionSpaceAccess(req.user, space);
    if (reaction === null) {
      await DiscussionReaction.deleteOne({ postId: post._id, userId: req.user._id });
    } else {
      await DiscussionReaction.findOneAndUpdate(
        { postId: post._id, userId: req.user._id },
        { $set: { schoolId: req.user.schoolId, reaction } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );
    }
    const counts = await DiscussionReaction.aggregate([
      { $match: { postId: post._id, schoolId: req.user.schoolId } },
      { $group: { _id: '$reaction', count: { $sum: 1 } } },
    ]);
    const response = { likes: 0, dislikes: 0, mine: reaction };
    counts.forEach((item) => { response[item._id === 'like' ? 'likes' : 'dislikes'] = item.count; });
    return res.json({ reactions: response });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to save reaction.' });
  }
};

exports.listTeachers = async (req, res) => {
  try {
    if (req.user.role !== 'student') throw fail(403, 'Only students can start a teacher conversation.');
    const classSubjectId = String(req.query.classSubjectId || '');
    await assertClassSubjectAccess(req.user, classSubjectId);
    const [classSubject, topics] = await Promise.all([
      ClassSubject.findOne({ _id: classSubjectId, schoolId: req.user.schoolId }).select('instructorId').lean(),
      Topic.find({ schoolId: req.user.schoolId, classSubjectId, isPublished: true }).distinct('instructorId'),
    ]);
    const teacherIds = [...new Set([classSubject?.instructorId, ...topics].filter(Boolean).map(String))];
    const teachers = await Staff.find({
      _id: { $in: teacherIds },
      schoolId: req.user.schoolId,
      role: { $in: ['instructor', 'tutor'] },
      isActive: true,
    }).select('name photoUrl role').sort({ name: 1 }).lean();
    return res.json({ teachers });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to load instructors.' });
  }
};

exports.startConversation = async (req, res) => {
  try {
    if (req.user.role !== 'student') throw fail(403, 'Only students can start conversations.');
    const { classSubjectId, instructorId } = req.body || {};
    await assertClassSubjectAccess(req.user, classSubjectId);
    assertObjectId(instructorId, 'Instructor ID');
    const [classSubject, instructor, topicAssignment] = await Promise.all([
      ClassSubject.findOne({ _id: classSubjectId, schoolId: req.user.schoolId }).lean(),
      Staff.findOne({
        _id: instructorId,
        schoolId: req.user.schoolId,
        role: { $in: ['instructor', 'tutor'] },
        isActive: true,
      }).select('_id').lean(),
      Topic.exists({
        schoolId: req.user.schoolId,
        classSubjectId,
        instructorId,
        isPublished: true,
      }),
    ]);
    const subjectAssignment = String(classSubject?.instructorId || '') === String(instructorId);
    if (!instructor || (!subjectAssignment && !topicAssignment)) {
      throw fail(403, 'The selected instructor does not teach this subject.');
    }
    const conversation = await ChatConversation.findOneAndUpdate(
      {
        schoolId: req.user.schoolId,
        classSubjectId,
        studentId: req.user._id,
        instructorId,
      },
      { $setOnInsert: { schoolId: req.user.schoolId, classSubjectId, studentId: req.user._id, instructorId } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    ).populate('studentId instructorId', 'name photoUrl role').populate('classSubjectId');
    return res.status(201).json({ conversation });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to start conversation.' });
  }
};

exports.listConversations = async (req, res) => {
  try {
    const filter = { schoolId: schoolIdOf(req.user) };
    if (req.user.role === 'student') filter.studentId = req.user._id;
    else if (['instructor', 'tutor'].includes(req.user.role)) filter.instructorId = req.user._id;
    else throw fail(403, 'Your role cannot access these conversations.');
    const conversations = await ChatConversation.find(filter)
      .sort({ lastMessageAt: -1 })
      .limit(100)
      .populate('studentId instructorId', 'name photoUrl role')
      .populate({ path: 'classSubjectId', select: 'subjectId', populate: { path: 'subjectId', select: 'name code' } })
      .lean();
    return res.json({ conversations });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to load conversations.' });
  }
};

exports.listMessages = async (req, res) => {
  try {
    assertObjectId(req.params.conversationId, 'Conversation ID');
    const conversation = await ChatConversation.findOne({
      _id: req.params.conversationId,
      schoolId: schoolIdOf(req.user),
    }).lean();
    await assertConversationAccess(req.user, conversation);
    const before = req.query.before ? new Date(req.query.before) : null;
    if (before && Number.isNaN(before.getTime())) throw fail(400, 'Message cursor is invalid.');
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const messages = await ChatMessage.find({
      schoolId: req.user.schoolId,
      conversationId: conversation._id,
      deletedAt: null,
      ...(before ? { createdAt: { $lt: before } } : {}),
    }).sort({ createdAt: -1 }).limit(limit)
      .populate('senderId', 'name role photoUrl')
      .populate({
        path: 'replyTo',
        match: { schoolId: conversation.schoolId, conversationId: conversation._id, deletedAt: null },
        select: 'body senderId createdAt',
        populate: { path: 'senderId', select: 'name role' },
      })
      .lean();
    return res.json({
      messages: messages.reverse().map((message) => ({
        ...message,
        attachments: message.attachments.map(attachmentUrl),
      })),
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to load messages.' });
  }
};

exports.sendMessage = async (req, res) => {
  try {
    const files = req.files || [];
    try { await validateFiles(files); } catch (error) { safeDeleteFiles(files); throw error; }
    const body = cleanText(req.body.body, 5000);
    if (!body && !files.length) {
      safeDeleteFiles(files);
      return res.status(400).json({ message: 'Write a message or attach a file.' });
    }
    assertObjectId(req.params.conversationId, 'Conversation ID');
    const conversation = await ChatConversation.findOne({
      _id: req.params.conversationId,
      schoolId: schoolIdOf(req.user),
      isClosed: false,
    });
    await assertConversationAccess(req.user, conversation);
    const replyToId = String(req.body.replyToId || '').trim();
    if (replyToId) {
      assertObjectId(replyToId, 'Reply message ID');
      const parentMessage = await ChatMessage.exists({
        _id: replyToId,
        schoolId: conversation.schoolId,
        conversationId: conversation._id,
        deletedAt: null,
      });
      if (!parentMessage) throw fail(404, 'The message you are replying to is not available in this conversation.');
    }
    const message = await ChatMessage.create({
      schoolId: req.user.schoolId,
      conversationId: conversation._id,
      senderId: req.user._id,
      replyTo: replyToId || null,
      body,
      attachments: files.map(formatAttachment),
    });
    conversation.lastMessageAt = message.createdAt;
    await conversation.save();
    await message.populate([
      { path: 'senderId', select: 'name role photoUrl' },
      {
        path: 'replyTo',
        match: { schoolId: conversation.schoolId, conversationId: conversation._id, deletedAt: null },
        select: 'body senderId createdAt',
        populate: { path: 'senderId', select: 'name role' },
      },
    ]);
    const formatted = {
      ...message.toObject(),
      attachments: message.attachments.map(attachmentUrl),
    };
    const io = req.app.get('io');
    if (io) io.to(`conversation:${conversation._id}`).emit('chat:message', formatted);
    return res.status(201).json({ message: formatted });
  } catch (error) {
    if (req.files?.length) safeDeleteFiles(req.files);
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to send message.' });
  }
};

exports.getAttachment = async (req, res) => {
  try {
    const fileKey = String(req.params.fileKey || '');
    if (!/^[a-f0-9]{32}$/.test(fileKey)) throw fail(404, 'Attachment not found.');
    const [message, post, comment] = await Promise.all([
      ChatMessage.findOne({ 'attachments.fileKey': fileKey, schoolId: schoolIdOf(req.user) }).lean(),
      DiscussionPost.findOne({ 'attachments.fileKey': fileKey, schoolId: req.user.schoolId }).lean(),
      DiscussionComment.findOne({ 'attachments.fileKey': fileKey, schoolId: req.user.schoolId }).lean(),
    ]);
    let attachment;
    if (message) {
      const conversation = await ChatConversation.findOne({ _id: message.conversationId, schoolId: req.user.schoolId }).lean();
      const isParticipant = conversation && (
        String(conversation.studentId) === String(req.user._id) ||
        String(conversation.instructorId) === String(req.user._id)
      );
      if (isParticipant) {
        await assertConversationAccess(req.user, conversation);
      } else {
        await requireSafeguarding(req);
        const reason = requireReason(req);
        if (!conversation) throw fail(404, 'Attachment not found.');
        await auditMonitoring(req, 'monitor_read', conversation._id, reason);
      }
      attachment = message.attachments.find((item) => item.fileKey === fileKey);
    } else if (post) {
      const space = await DiscussionSpace.findOne({ _id: post.spaceId, schoolId: req.user.schoolId }).lean();
      await assertDiscussionSpaceAccess(req.user, space);
      attachment = post.attachments.find((item) => item.fileKey === fileKey);
    } else if (comment) {
      const parentPost = await DiscussionPost.findOne({ _id: comment.postId, schoolId: req.user.schoolId }).lean();
      const space = parentPost && await DiscussionSpace.findOne({ _id: parentPost.spaceId, schoolId: req.user.schoolId }).lean();
      await assertDiscussionSpaceAccess(req.user, space);
      attachment = comment.attachments.find((item) => item.fileKey === fileKey);
    }
    if (!attachment) throw fail(404, 'Attachment not found.');
    const extension = Object.keys(formats).find((key) => formats[key] === attachment.mimeType);
    if (!extension) throw fail(404, 'Attachment not found.');
    const filePath = path.join(PRIVATE_UPLOAD_ROOT, `${fileKey}${extension}`);
    if (!fs.existsSync(filePath)) throw fail(404, 'Attachment is unavailable.');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', attachment.mimeType);
    res.setHeader(
      'Content-Disposition',
      attachment.mimeType.startsWith('image/') ? 'inline' : `attachment; filename="${attachment.fileName.replace(/["\\\r\n]/g, '_')}"`
    );
    return res.sendFile(filePath);
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to load attachment.' });
  }
};

exports.monitorConversations = async (req, res) => {
  try {
    await requireSafeguarding(req);
    const reason = requireReason(req);
    const conversations = await ChatConversation.find({ schoolId: schoolIdOf(req.user) })
      .sort({ lastMessageAt: -1 })
      .limit(100)
      .populate('studentId instructorId', 'name role')
      .populate({ path: 'classSubjectId', select: 'subjectId', populate: { path: 'subjectId', select: 'name' } })
      .lean();
    await auditMonitoring(req, 'monitor_list', null, reason);
    return res.json({ conversations });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to review conversations.' });
  }
};

exports.monitorMessages = async (req, res) => {
  try {
    await requireSafeguarding(req);
    const reason = requireReason(req);
    assertObjectId(req.params.conversationId, 'Conversation ID');
    const conversation = await ChatConversation.findOne({
      _id: req.params.conversationId,
      schoolId: schoolIdOf(req.user),
    }).lean();
    if (!conversation) throw fail(404, 'Conversation not found.');
    await auditMonitoring(req, 'monitor_read', conversation._id, reason);
    const messages = await ChatMessage.find({
      schoolId: req.user.schoolId,
      conversationId: conversation._id,
      deletedAt: null,
    }).sort({ createdAt: 1 }).limit(500).populate('senderId', 'name role').lean();
    return res.json({ messages: messages.map((message) => ({
      ...message,
      attachments: message.attachments.map(attachmentUrl),
    })) });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to review messages.' });
  }
};

exports.setSafeguardingOfficer = async (req, res) => {
  try {
    if (req.user.role !== 'sch-admin') throw fail(403, 'Only a school administrator can manage safeguarding access.');
    assertObjectId(req.params.userId, 'User ID');
    if (typeof req.body?.enabled !== 'boolean') throw fail(400, 'enabled must be true or false.');
    const target = await Staff.findOneAndUpdate({
      _id: req.params.userId,
      schoolId: schoolIdOf(req.user),
      role: { $in: ['instructor', 'academic'] },
      isActive: true,
    }, { $set: { safeguardingOfficer: req.body.enabled } }, { returnDocument: 'after' })
      .select('_id name role safeguardingOfficer')
      .lean();
    if (!target) throw fail(404, 'Active instructor or academic staff member not found.');
    return res.json({ user: target });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to update safeguarding access.' });
  }
};

exports.listSafeguardingOfficers = async (req, res) => {
  try {
    if (req.user.role !== 'sch-admin') throw fail(403, 'Only a school administrator can manage safeguarding access.');
    const officers = await Staff.find({
      schoolId: schoolIdOf(req.user),
      role: { $in: ['instructor', 'academic'] },
    }).select('_id name role safeguardingOfficer isActive').sort({ name: 1 }).lean();
    return res.json({ officers });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to load safeguarding officers.' });
  }
};

exports.deleteMonitoredConversation = async (req, res) => {
  try {
    if (req.user.role !== 'sch-admin') throw fail(403, 'Only a school administrator can delete retained conversations.');
    const reason = requireReason(req);
    assertObjectId(req.params.conversationId, 'Conversation ID');
    const conversation = await ChatConversation.findOne({
      _id: req.params.conversationId,
      schoolId: schoolIdOf(req.user),
    }).lean();
    if (!conversation) throw fail(404, 'Conversation not found.');
    await auditMonitoring(req, 'monitor_delete', conversation._id, reason);
    const messages = await ChatMessage.find({ conversationId: conversation._id, schoolId: req.user.schoolId }).select('attachments').lean();
    const keys = messages.flatMap((message) => message.attachments.map((item) => item.fileKey));
    await Promise.all([
      ChatMessage.deleteMany({ conversationId: conversation._id, schoolId: req.user.schoolId }),
      ChatConversation.deleteOne({ _id: conversation._id, schoolId: req.user.schoolId }),
      ...keys.map((key) => Promise.all(Object.keys(formats).map((extension) => (
        fs.promises.unlink(path.join(PRIVATE_UPLOAD_ROOT, `${key}${extension}`)).catch(() => {})
      )))),
    ]);
    return res.json({ message: 'Conversation and its retained messages were deleted.' });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to delete conversation.' });
  }
};

exports.listMonitoringAudit = async (req, res) => {
  try {
    if (req.user.role !== 'sch-admin') throw fail(403, 'Only a school administrator can view monitoring audit history.');
    const entries = await CommunicationAudit.find({ schoolId: schoolIdOf(req.user) })
      .sort({ createdAt: -1 })
      .limit(200)
      .populate('actorId', 'name role')
      .lean();
    return res.json({ entries });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Unable to load audit history.' });
  }
};
