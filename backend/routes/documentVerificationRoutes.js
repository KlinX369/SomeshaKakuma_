const express = require('express');
const { rateLimit } = require('express-rate-limit');
const controller = require('../controllers/documentVerificationController');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();
const publicVerificationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { status: 'rate_limited', message: 'Too many verification attempts. Please try again later.' },
});

router.get('/public/:code', publicVerificationLimiter, controller.verify);
router.use(protect, authorize('sch-admin', 'system-admin', 'academic', 'finance'));
router.get('/', controller.listIssued);
router.post('/issue', controller.issue);
router.post('/invoices/:invoiceId', authorize('finance', 'sch-admin', 'system-admin'), controller.issueInvoice);
router.patch('/:id/revoke', controller.revoke);

module.exports = router;
