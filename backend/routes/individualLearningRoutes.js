const express = require('express');
const rateLimit = require('express-rate-limit');
const controller = require('../controllers/individualLearningController');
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

router.get('/certificates/verify/:code', verificationLimiter, controller.verifyCertificate);
router.use(protect, authorize('individual'));
router.get('/courses', controller.listCourses);
router.post('/courses/:courseId/enroll', controller.enroll);
router.get('/courses/:courseId', controller.getCourse);
router.post('/courses/:courseId/lessons/:lessonId/complete', lessonCompletionLimiter, controller.completeLesson);
router.get('/courses/:courseId/lessons/:lessonId/file', controller.downloadLesson);
router.post('/courses/:courseId/assignments/:assignmentId/submit', controller.submitAssignment);
router.post('/courses/:courseId/certificate-payment', paymentLimiter, controller.startCertificatePayment);
router.get('/certificate-payments/:paymentId/status', controller.getCertificatePaymentStatus);
router.get('/certificates', controller.listCertificates);

module.exports = router;
