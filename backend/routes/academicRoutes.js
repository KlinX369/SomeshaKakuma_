
const express = require('express');
const router = express.Router();
const academicController = require('../controllers/academicController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('academic', 'sch-admin', 'system-admin'));

router.get('/stats', academicController.getStats);

// Exams
router.get(
    '/exams',
    authorize('academic', 'sch-admin'),
    academicController.getExams
);

router.post(
    '/exams',
    authorize('sch-admin'),
    academicController.createExam
);

router.patch(
    '/exams/:examId',
    authorize('sch-admin'),
    academicController.updateExam
);

router.delete(
    '/exams/:examId',
    authorize('sch-admin'),
    academicController.deleteExam
);

router.patch(
    '/exams/:examId/publish',
    authorize('sch-admin'),
    academicController.publishMasterExam
);

router.get(
    '/exams/:examId/class/:classStreamId/matrix',
    authorize('sch-admin', 'academic'),
    academicController.getExamMatrix
);

router.get('/rankings', academicController.getRankings);

router.get('/curriculum', academicController.getCurriculum);
router.patch('/curriculum/:id', academicController.updateCurriculum);

router.get('/grading-scale', academicController.getGradingScale);
router.patch('/grading-scale', academicController.updateGradingScale);

module.exports = router;
