const express = require('express');
const router = express.Router();
const systemAdminController = require('../controllers/systemAdminDashboardController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('system-admin'));

router.get('/stats', systemAdminController.getDashboardStats);
router.get('/organizations', systemAdminController.getOrganizations);
router.post('/organizations', systemAdminController.createOrganization);
router.get('/schools', systemAdminController.getSchools);
router.post('/schools', systemAdminController.createSchool);

module.exports = router;