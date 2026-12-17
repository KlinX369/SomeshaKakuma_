const mongoose = require('mongoose');
const IndividualAIConversation = require('../models/IndividualAIConversation');
const IndividualAIMessage = require('../models/IndividualAIMessage');
const PlatformCourse = require('../models/PlatformCourse');
const {
  askIndividualLearnerQuestion,
  askPlatformCourseQuestion,
} = require('../services/platformCourseAssistantService');
const {
  getCourseProgress,
  refreshEnrollmentCompletion,
} = require('../services/platformCourseCertificateService');
const { getChapter, getCourseUnits } = require('../services/platformCourseLearningService');

const HISTORY_LIMIT = 8;
const MESSAGE_LIMIT = 2000;

function fail(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function respondError(res, error, fallback, tag) {
  const status = error.statusCode || 500;
  if (status >= 500) console.error(tag, error);
  return res.status(status).json({
    ...(error.code ? { code: error.code } : {}),
    message: error.statusCode ? error.message : fallback,
  });
}

async function findOwnedConversation(learnerId, conversationId) {
  if (!mongoose.isValidObjectId(conversationId)) throw fail(404, 'Conversation not found.');
  const conversation = await IndividualAIConversation.findOne({
    _id: conversationId,
    learnerId,
  });
  if (!conversation) throw fail(404, 'Conversation not found.');
  return conversation;
}

function assertConversationScope(conversation, courseId) {
  const expectedCourseId = parseCourseId(courseId);
  const storedCourseId = conversation.courseId ? String(conversation.courseId) : null;
  if ((expectedCourseId ? String(expectedCourseId) : null) !== storedCourseId) {
    throw fail(404, 'Conversation not found.');
  }
}

async function findEnrolledCourse(courseId, learnerId) {
  if (!mongoose.isValidObjectId(courseId)) throw fail(400, 'Course ID is invalid.');
  const course = await PlatformCourse.findOne({ _id: courseId, status: 'published' });
  if (!course) throw fail(404, 'Published course not found.');
  const progress = await getCourseProgress(course._id, learnerId);
  if (!progress) throw fail(403, 'Enroll in this course before accessing its assistant.');
  await refreshEnrollmentCompletion(progress);
  return { course, progress };
}

function parseCourseId(value) {
  if (value === undefined || value === null || value === '') return null;
  return value;
}

exports.list = async (req, res) => {
  try {
    const courseId = parseCourseId(req.query.courseId);
    if (courseId) await findEnrolledCourse(courseId, req.user._id);
    const filter = { learnerId: req.user._id, courseId: courseId || null };
    const conversations = await IndividualAIConversation.find(filter)
      .sort({ lastMessageAt: -1, _id: -1 })
      .select('_id courseId title lastMessageAt createdAt updatedAt')
      .lean();
    return res.json({ conversations });
  } catch (error) {
    return respondError(res, error, 'Unable to load AI chat history.', '[INDIVIDUAL AI HISTORY LIST ERROR]');
  }
};

exports.create = async (req, res) => {
  try {
    const courseId = parseCourseId(req.body?.courseId);
    if (courseId) await findEnrolledCourse(courseId, req.user._id);
    const title = String(req.body?.title || 'New chat').trim().slice(0, 80) || 'New chat';
    const conversation = await IndividualAIConversation.create({
      learnerId: req.user._id,
      courseId: courseId || null,
      title,
    });
    return res.status(201).json({
      conversation: {
        id: String(conversation._id),
        courseId: conversation.courseId ? String(conversation.courseId) : null,
        title: conversation.title,
        lastMessageAt: conversation.lastMessageAt,
        createdAt: conversation.createdAt,
        updatedAt: conversation.updatedAt,
      },
    });
  } catch (error) {
    return respondError(res, error, 'Unable to create an AI conversation.', '[INDIVIDUAL AI CONVERSATION CREATE ERROR]');
  }
};

exports.get = async (req, res) => {
  try {
    const conversation = await findOwnedConversation(req.user._id, req.params.conversationId);
    assertConversationScope(conversation, req.query.courseId);
    if (conversation.courseId) await findEnrolledCourse(conversation.courseId, req.user._id);
    const messages = await IndividualAIMessage.find({
      conversationId: conversation._id,
      learnerId: req.user._id,
    }).sort({ createdAt: 1, _id: 1 }).lean();
    return res.json({
      conversation: {
        id: String(conversation._id),
        courseId: conversation.courseId ? String(conversation.courseId) : null,
        title: conversation.title,
        lastMessageAt: conversation.lastMessageAt,
        createdAt: conversation.createdAt,
        updatedAt: conversation.updatedAt,
      },
      messages: messages.map(({ _id, role, content, citations, createdAt }) => ({
        id: String(_id),
        role,
        content,
        citations,
        createdAt,
      })),
    });
  } catch (error) {
    return respondError(res, error, 'Unable to load this AI conversation.', '[INDIVIDUAL AI CONVERSATION LOAD ERROR]');
  }
};

exports.remove = async (req, res) => {
  try {
    const conversation = await findOwnedConversation(req.user._id, req.params.conversationId);
    assertConversationScope(conversation, req.query.courseId);
    await IndividualAIMessage.deleteMany({
      conversationId: conversation._id,
      learnerId: req.user._id,
    });
    await conversation.deleteOne();
    return res.status(204).end();
  } catch (error) {
    return respondError(res, error, 'Unable to delete this AI conversation.', '[INDIVIDUAL AI CONVERSATION DELETE ERROR]');
  }
};

exports.send = async (req, res) => {
  try {
    const conversation = await findOwnedConversation(req.user._id, req.params.conversationId);
    assertConversationScope(conversation, req.query.courseId);
    const question = String(req.body?.message || '').trim().slice(0, MESSAGE_LIMIT);
    if (!question) throw fail(400, 'Question is required.');

    let result;
    if (conversation.courseId) {
      const { course, progress } = await findEnrolledCourse(conversation.courseId, req.user._id);
      const availableChapterKeys = getCourseUnits(progress)
        .filter((unit) => !unit.locked)
        .map((unit) => unit.id);
      const previousMessages = await IndividualAIMessage.find({
        conversationId: conversation._id,
        learnerId: req.user._id,
      }).sort({ createdAt: -1, _id: -1 }).limit(HISTORY_LIMIT).lean();
      result = await askPlatformCourseQuestion(
        course._id,
        question,
        previousMessages.reverse().map(({ role, content }) => ({ role, content })),
        availableChapterKeys
      );
    } else {
      const previousMessages = await IndividualAIMessage.find({
        conversationId: conversation._id,
        learnerId: req.user._id,
      }).sort({ createdAt: -1, _id: -1 }).limit(HISTORY_LIMIT).lean();
      result = await askIndividualLearnerQuestion(
        req.user._id,
        question,
        previousMessages.reverse().map(({ role, content }) => ({ role, content }))
      );
    }

    await IndividualAIMessage.insertMany([
      {
        conversationId: conversation._id,
        learnerId: req.user._id,
        role: 'user',
        content: question,
      },
      {
        conversationId: conversation._id,
        learnerId: req.user._id,
        role: 'assistant',
        content: String(result.answer || '').slice(0, 10000),
        citations: result.citations || [],
      },
    ]);

    const lastMessageAt = new Date();
    await IndividualAIConversation.updateOne(
      { _id: conversation._id, learnerId: req.user._id },
      { $set: { lastMessageAt } }
    );
    return res.json({
      answer: result.answer,
      citations: result.citations || [],
      lastMessageAt,
    });
  } catch (error) {
    return respondError(res, error, 'The AI assistant could not complete your request.', '[INDIVIDUAL AI MESSAGE ERROR]');
  }
};
