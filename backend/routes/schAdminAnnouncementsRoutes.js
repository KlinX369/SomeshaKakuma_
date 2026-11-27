const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/schAdminAnnouncementsController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('sch-admin', 'system-admin'));

// Org-wide (read-only for sch-admin)
router.get('/organization', ctrl.getOrgAnnouncements);

// School-personal (existing)
router.get('/', ctrl.getSchoolAnnouncements);
router.post('/', ctrl.createSchoolAnnouncement);
router.patch('/:id', ctrl.updateSchoolAnnouncement);
router.delete('/:id', ctrl.deleteSchoolAnnouncement);

// NEW: lifecycle
router.post('/:id/publish', ctrl.publishAnnouncement);
router.post('/:id/archive', ctrl.archiveAnnouncement);
router.post('/:id/duplicate', ctrl.duplicateAnnouncement);

// NEW: read receipts
router.get('/:id/readers', ctrl.getAnnouncementReaders);
router.patch('/:id/read', ctrl.markAnnouncementRead);

module.exports = router;