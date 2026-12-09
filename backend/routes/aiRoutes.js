const express = require('express');
const router = express.Router();
const c = require('../controllers/aiController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { rateLimit } = require('express-rate-limit');

const courseChatLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  keyGenerator: (req) => `course-ai:${String(req.user?._id || req.user?.id || 'anonymous')}`,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Course assistant rate limit reached. Please wait a minute.' },
});

router.use(protect);

router.get('/welcome', c.welcome);
router.get('/status', authorize('system-admin', 'sch-admin', 'instructor', 'tutor'), c.status);
router.post('/chat', c.chat);
router.post('/materials/:materialId/chat', authorize('student'), courseChatLimiter, c.materialChat);

module.exports = router;