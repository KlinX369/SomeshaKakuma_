const express = require('express');
const router = express.Router();
const c = require('../controllers/studentMaterialsController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('student'));

router.get('/materials', c.listPublishedContent);
router.get('/assignments/:id', c.getAssignment);
router.post('/assignments/:id/submit', c.submitAssignment);
router.post('/progress', c.updateLearningProgress);

module.exports = router;