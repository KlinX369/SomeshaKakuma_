const express = require('express');
const router = express.Router();
const instructorController = require('../controllers/instructorController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('instructor', 'tutor', 'system-admin'));

router.get('/dashboard', instructorController.getMyDashboard);
router.get('/classes', instructorController.getMyClasses);
router.patch('/profile', instructorController.updateMyProfilePhoto);
router.post('/submit-marks', instructorController.submitMarks);
router.patch('/exams/:examId/publish', instructorController.publishClassExam);

// Attendance — save (class or subject) + overview + roster + drill-down
router.post('/attendance', instructorController.saveAttendance);
router.get('/attendance/overview', instructorController.getAttendanceOverview);
router.get('/attendance/roster', instructorController.getAttendanceRoster);
router.get('/attendance/marking-roster', instructorController.getRosterForMarking);
router.get('/assessment-roster', instructorController.getAssessmentRoster);

// Materials
// Topics
router.get('/topics', instructorController.getTopics);
router.post('/topics', instructorController.createTopic);
router.patch('/topics/:id', instructorController.updateTopic);
router.delete('/topics/:id', instructorController.deleteTopic);
router.patch('/topics/:id/reorder', instructorController.reorderTopic);

// Materials
router.get('/materials', instructorController.getInstructorMaterials);
router.post('/materials', instructorController.createTopicMaterial);
router.delete('/materials/:id', instructorController.deleteTopicMaterial);
router.patch('/materials/:id/reorder', instructorController.reorderTopicMaterial);

// Assignments
router.post('/assignments', instructorController.createTopicAssignment);
router.delete('/assignments/:id', instructorController.deleteTopicAssignment);
router.patch('/assignments/:id/reorder', instructorController.reorderTopicAssignment);
router.get('/assignments/:id/submissions', instructorController.getAssignmentSubmissions);

// Grading
router.patch('/submissions/:id', instructorController.gradeSubmission);

module.exports = router;