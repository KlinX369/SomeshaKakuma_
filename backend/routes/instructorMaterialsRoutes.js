const express = require('express');
const router = express.Router();
const c = require('../controllers/instructorMaterialsController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('instructor', 'tutor'));

// Topics
router.get('/topics', c.listTopics);
router.post('/topics', c.createTopic);
router.patch('/topics/:id', c.updateTopic);
router.delete('/topics/:id', c.deleteTopic);
router.patch('/topics/:id/reorder', c.reorderTopic);

// Materials
router.post('/materials', c.createMaterial);
router.patch('/materials/:id', c.updateMaterial);
router.delete('/materials/:id', c.deleteMaterial);
router.patch('/materials/:id/reorder', c.reorderMaterial);

// Assignments
router.post('/assignments', c.createAssignment);
router.patch('/assignments/:id', c.updateAssignment);
router.delete('/assignments/:id', c.deleteAssignment);
router.patch('/assignments/:id/reorder', c.reorderAssignment);

// Submissions & grading
router.get('/assignments/:id/submissions', c.listSubmissions);
router.patch('/submissions/:id', c.gradeSubmission);

module.exports = router;