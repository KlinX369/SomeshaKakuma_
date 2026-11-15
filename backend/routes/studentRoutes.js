const express = require('express');
const router = express.Router();
const studentController = require('../controllers/studentController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('student'));

router.get('/enrollment-setup', studentController.getEnrollmentSetup);
router.post('/submit-enrollment', studentController.submitEnrollment);

module.exports = router;