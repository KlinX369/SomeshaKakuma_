const express = require('express');
const router = express.Router();
const orgAdminController = require('../controllers/orgAdminController');
const { protect, authorize } = require('../middleware/authMiddleware');

// Protect all routes, only 'org-admin' can access
router.use(protect, authorize('org-admin', 'system-admin'));

router.get('/stats', orgAdminController.getNetworkStats);
router.get('/schools', orgAdminController.getSchools);
router.post('/schools', orgAdminController.createSchool);
router.post('/impersonate/:schoolId', orgAdminController.impersonateAdmin);
router.post('/announcements', orgAdminController.createAnnouncement);
router.get('/rankings', orgAdminController.getRankings);

module.exports = router;