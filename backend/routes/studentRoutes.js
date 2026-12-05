const express = require('express');
const router = express.Router();
const studentController = require('../controllers/studentController');
const studentLibraryController = require('../controllers/studentLibraryController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('student'));

router.get('/enrollment-setup', studentController.getEnrollmentSetup);
router.post('/submit-enrollment', studentController.submitEnrollment);
router.get('/profile', studentController.getMyProfile);
router.get('/grades', studentController.getMyGrades);
router.get('/attendance', studentController.getMyAttendance);
router.get('/fees', studentController.getMyFees);   // NEW
router.get('/library/books', studentLibraryController.listBooks);
router.get('/library/books/:id/digital', studentLibraryController.getDigitalAccess);
router.get('/library/loans', studentLibraryController.listMyLoans);
router.get('/library/reservations', studentLibraryController.listMyReservations);
router.post('/library/reservations', studentLibraryController.requestBook);
router.delete('/library/reservations/:id', studentLibraryController.cancelMyRequest);
router.get('/announcements', studentController.getMyAnnouncements);          // NEW
router.patch('/announcements/:id/read', studentController.markAnnouncementRead);  // NEW

module.exports = router;