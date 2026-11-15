const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/schAdminAcademicsController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('sch-admin', 'system-admin'));

// Subjects
router.post('/subjects', ctrl.createSubject);
router.get('/subjects', ctrl.getSubjects);

// Classes
router.post('/classes', ctrl.createClass);
router.get('/classes', ctrl.getClasses);
router.delete('/classes/:id', ctrl.deleteClass);

// Streams
router.post('/streams', ctrl.createStream);
router.get('/streams', ctrl.getStreams);
router.delete('/streams/:id', ctrl.deleteStream);

// Class-Subject Assignments
router.post('/class-subjects', ctrl.createClassSubject);
router.post('/class-subjects/bulk', ctrl.bulkAssignClassSubjects); // <-- NEW
router.get('/class-subjects', ctrl.getClassSubjects);

// Clusters
router.post('/clusters', ctrl.createCluster);
router.get('/clusters', ctrl.getClusters);

module.exports = router;