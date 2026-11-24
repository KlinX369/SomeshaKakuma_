const express = require('express');
const router = express.Router();
const studentController = require('../controllers/studentController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('student'));

router.get('/enrollment-setup', studentController.getEnrollmentSetup);
router.post('/submit-enrollment', studentController.submitEnrollment);
router.get('/profile', studentController.getMyProfile);
router.get('/grades', studentController.getMyGrades);
router.get('/attendance', studentController.getMyAttendance);

module.exports = router;