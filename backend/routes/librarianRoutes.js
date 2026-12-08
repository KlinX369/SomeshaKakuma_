const express = require('express');
const router = express.Router();
const librarianController = require('../controllers/librarianController');
const { protect, authorize } = require('../middleware/authMiddleware');

// EXPANDED: sch-admin now has oversight access
router.use(protect, authorize('librarian', 'sch-admin', 'system-admin'));

// Existing
router.get('/dashboard', librarianController.getDashboardData);
router.get('/books', librarianController.getBooks);
router.post('/books', librarianController.addBook);
router.get('/members', librarianController.getMembers);
router.post('/borrow', librarianController.issueBook);
router.patch('/return/:id', librarianController.returnBook);
router.get('/active-borrowings', librarianController.getActiveBorrowings);
router.get('/reservations', librarianController.getReservations);

// NEW: catalog
router.get('/books/:id', librarianController.getBookById);
router.patch('/books/:id', librarianController.updateBook);
router.delete('/books/:id', librarianController.deleteBook);

// NEW: borrowings
router.get('/borrowings', librarianController.listBorrowings);
router.patch('/borrowings/:id/extend', librarianController.extendBorrowing);
router.patch('/borrowings/:id/waive-fine', librarianController.waiveFine);
router.post('/borrowings/:id/charge-to-fees', librarianController.chargeFineToFees);
router.post('/borrowings/mark-overdue', librarianController.markOverdue);

// NEW: reservations
router.get('/reservations/all', librarianController.listReservations);
router.post('/reservations/:id/fulfil', librarianController.fulfilReservation);
router.post('/reservations/:id/decline', librarianController.declineReservation);
router.post('/reservations/:id/cancel', librarianController.cancelReservation);

// NEW: members with status
router.get('/members/status', librarianController.getMembersWithStatus);
router.get('/members/:userId/history', librarianController.getMemberHistory);

// NEW: fines
router.get('/fines', librarianController.listFines);

// NEW: reports
router.get('/reports/inventory', librarianController.getInventoryReport);
router.get('/reports/overdue', librarianController.getOverdueReport);

module.exports = router;