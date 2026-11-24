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
// Compulsories
router.post('/compulsories', ctrl.saveCompulsories);
router.get('/compulsories', ctrl.getCompulsories);

//Departments
router.post('/departments', ctrl.createDepartment);
router.get('/departments', ctrl.getDepartments);
router.patch('/departments/:id', ctrl.updateDepartment);
router.delete('/departments/:id', ctrl.deleteDepartment);

// Class & Stream stats (for ClassNStreams.jsx)
router.get('/classes/:id/stats', ctrl.getClassStats);
router.get('/streams/:id/stats', ctrl.getStreamStats);

module.exports = router;