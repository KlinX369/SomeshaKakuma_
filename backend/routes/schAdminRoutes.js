const express = require('express');
const router = express.Router();
const schAdminController = require('../controllers/schAdminController');
const schoolSettingsController = require('../controllers/schoolSettingsController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('sch-admin', 'system-admin'));

router.get('/settings', schoolSettingsController.getSchoolSettings);
router.patch('/settings', schoolSettingsController.updateSchoolSettings);
router.get('/stats', schAdminController.getDashboardStats);
router.get('/users', schAdminController.getSchoolUsers);
router.post('/users', schAdminController.createUser);
router.patch('/users/:id/role', schAdminController.updateUserRole);
router.patch('/users/:id/status', schAdminController.toggleUserStatus);
router.delete('/users/:id', schAdminController.deleteUser);

// NEW: edit + profile endpoints
router.patch('/users/:id', schAdminController.updateUser);
router.get('/users/:id', schAdminController.getUserProfile);

// Student enrollment
router.post('/students', schAdminController.createStudent);
router.post('/students/:id/reset-password', schAdminController.resetStudentPassword);
router.get('/students/:id/profile', schAdminController.getStudentProfile);
router.patch('/students/:id/subjects', schAdminController.updateStudentSubjects);

// NEW: Instructor profile + teaching management
router.get('/instructors/:id/profile', schAdminController.getInstructorProfile);
router.post('/instructors/:id/teachings', schAdminController.assignInstructorTeaching);
router.delete('/instructors/:id/teachings/:classSubjectId', schAdminController.unassignInstructorTeaching);

module.exports = router;