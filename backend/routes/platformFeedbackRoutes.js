const express = require('express');
const rateLimit = require('express-rate-limit');
const controller = require('../controllers/platformFeedbackController');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();
const reportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { message: 'Too many reports submitted. Please try again later.' },
});

router.use(protect);
router.post('/', reportLimiter, controller.createReport);
router.get('/', authorize('system-admin'), controller.listReports);
router.patch('/:reportId', authorize('system-admin'), controller.updateReport);

module.exports = router;
