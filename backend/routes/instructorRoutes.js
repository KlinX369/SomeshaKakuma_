const express = require('express');
const router = express.Router();
const instructorController = require('../controllers/instructorController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('instructor', 'system-admin'));

router.get('/dashboard', instructorController.getMyDashboard);
router.post('/submit-marks', instructorController.submitMarks);
router.patch('/exams/:examId/publish', instructorController.publishClassExam);
router.post('/attendance', instructorController.saveAttendance);

// =========================================================
// NEW ROUTES FOR MATERIALS (CSRF removed since we use Bearer tokens)
// =========================================================
router.get('/materials', instructorController.getMaterials);
router.post('/materials', instructorController.createMaterial);

module.exports = router;