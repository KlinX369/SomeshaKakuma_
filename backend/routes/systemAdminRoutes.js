const express = require('express');
const router = express.Router();
const schAdminController = require('../controllers/schAdminController');
const { protect, authorize } = require('../middleware/authMiddleware');

// Only School Admins (and System Admins for testing) can access these
router.use(protect, authorize('sch-admin', 'system-admin'));

router.get('/stats', schAdminController.getDashboardStats);
router.get('/users', schAdminController.getSchoolUsers);
router.post('/users', schAdminController.createUser);
router.patch('/users/:id/role', schAdminController.updateUserRole);
router.patch('/users/:id/status', schAdminController.toggleUserStatus);
router.delete('/users/:id', schAdminController.deleteUser);

// NEW: Student enrollment
router.post('/students', schAdminController.createStudent);
router.post('/students/:id/reset-password', schAdminController.resetStudentPassword);

module.exports = router;