const express = require('express');
const rateLimit = require('express-rate-limit');
const controller = require('../controllers/individualLearningController');
const assistantConversations = require('../controllers/individualAIConversationController');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();
const skipLimitsInTests = () => process.env.NODE_ENV === 'test';
const paymentLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: skipLimitsInTests,
  message: { message: 'Too many certificate payment attempts. Try again in 15 minutes.' },
});
const verificationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: skipLimitsInTests,
  message: { status: 'rate_limited', message: 'Too many certificate verification attempts.' },
});
const lessonCompletionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: skipLimitsInTests,
  message: { message: 'Too many lesson completion attempts. Try again in 15 minutes.' },
});
const assignmentSubmissionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: skipLimitsInTests,
  message: { message: 'Too many task submissions. Try again in 15 minutes.' },
});
const courseHeartbeatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: skipLimitsInTests,
  message: { message: 'Too many course activity heartbeats. Try again in 15 minutes.' },
});
const courseAssistantLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: skipLimitsInTests,
  message: { message: 'Course assistant rate limit reached. Please wait a minute.' },
});
const learningAssistantLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: skipLimitsInTests,
  message: { message: 'Learning assistant rate limit reached. Please wait a minute.' },
});

router.get('/certificates/verify/:code', verificationLimiter, controller.verifyCertificate);
router.get('/courses/:courseId/lessons/:lessonId/file/stream', controller.streamLessonMedia);
router.use(protect, authorize('individual'));
router.get('/courses', controller.listCourses);
router.get('/grades', controller.listLearnerGrades);
router.get('/assistant/conversations', assistantConversations.list);
router.post('/assistant/conversations', assistantConversations.create);
router.get('/assistant/conversations/:conversationId', assistantConversations.get);
router.delete('/assistant/conversations/:conversationId', assistantConversations.remove);
router.post('/assistant/conversations/:conversationId/messages', learningAssistantLimiter, assistantConversations.send);
router.post('/assistant', learningAssistantLimiter, controller.askLearningAssistant);
router.post('/courses/:courseId/enroll', controller.enroll);
router.post('/courses/:courseId/activity/visit', controller.recordCourseVisit);
router.post('/courses/:courseId/activity/heartbeat', courseHeartbeatLimiter, controller.recordCourseHeartbeat);
router.get('/courses/:courseId/leaderboard', controller.getCourseLeaderboard);
router.post('/courses/:courseId/assistant', courseAssistantLimiter, controller.askCourseAssistant);
router.get('/courses/:courseId', controller.getCourse);
router.post('/courses/:courseId/lessons/:lessonId/complete', lessonCompletionLimiter, controller.completeLesson);
router.get('/courses/:courseId/lessons/:lessonId/file', controller.downloadLesson);
router.head('/courses/:courseId/lessons/:lessonId/file', controller.downloadLesson);
router.post('/courses/:courseId/lessons/:lessonId/file-access', controller.createLessonFileAccess);
router.post('/courses/:courseId/assignments/:assignmentId/submit', assignmentSubmissionLimiter, controller.submitAssignment);
router.post('/courses/:courseId/certificate-payment', paymentLimiter, controller.startCertificatePayment);
router.get('/certificate-payments/:paymentId/status', controller.getCertificatePaymentStatus);
router.get('/certificates', controller.listCertificates);

module.exports = router;
