const express = require('express');
const router = express.Router();
const academicController = require('../controllers/academicController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('academic', 'sch-admin', 'system-admin'));

router.get('/stats', academicController.getStats);
router.get('/exams', academicController.getExams);
router.post('/exams', academicController.createExam);
router.patch('/exams/:examId/publish', academicController.publishMasterExam);
router.get('/rankings', academicController.getRankings);
router.get('/curriculum', academicController.getCurriculum);
router.patch('/curriculum/:id', academicController.updateCurriculum);
router.get('/grading-scale', academicController.getGradingScale);
router.patch('/grading-scale', academicController.updateGradingScale);

module.exports = router;