const express = require('express');
const { rateLimit } = require('express-rate-limit');
const reportsController = require('../controllers/schAdminReportsController');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();
const emailReportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many report email requests. Try again later.' },
});

router.use(protect, authorize('sch-admin', 'system-admin'));
router.get('/options', reportsController.getOptions);
router.get('/id-card/students', reportsController.getIdCardStudents);
router.post('/id-card/verifications', reportsController.issueStudentIdCardVerifications);
router.get('/overview', reportsController.getOverview);
router.post('/students/:studentId/verification', reportsController.issueStudentReportVerification);
router.post('/students/:studentId/email', emailReportLimiter, reportsController.emailStudentReport);

module.exports = router;
