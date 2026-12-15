const express = require('express');
const router = express.Router();
const orgAdminController = require('../controllers/orgAdminController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('org-admin', 'system-admin'));

// Overview
router.get('/stats', orgAdminController.getNetworkStats);

// Schools
router.get('/schools', orgAdminController.getSchools);
router.post('/schools', orgAdminController.createSchool);
router.patch('/schools/:schoolId', orgAdminController.updateSchool);
router.post('/schools/:schoolId/resend-credentials', orgAdminController.resendSchoolAdminCredentials);
router.post('/impersonate/:schoolId', orgAdminController.impersonateAdmin);

// Announcements (list, create, edit, delete)
router.get('/announcements', orgAdminController.getAnnouncements);
router.post('/announcements', orgAdminController.createAnnouncement);
router.patch('/announcements/:id', orgAdminController.updateAnnouncement);
router.delete('/announcements/:id', orgAdminController.deleteAnnouncement);

// Performance
router.get('/performance', orgAdminController.getPerformanceOverview);
router.get('/rankings', orgAdminController.getRankings);

// Finance
router.get('/finance/overview', orgAdminController.getFinanceOverview);

module.exports = router;