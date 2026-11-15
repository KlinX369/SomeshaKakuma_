const express = require('express');
const router = express.Router();
const librarianController = require('../controllers/librarianController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('librarian', 'system-admin'));

router.get('/dashboard', librarianController.getDashboardData);
router.get('/books', librarianController.getBooks);
router.post('/books', librarianController.addBook);
router.get('/members', librarianController.getMembers);
router.post('/borrow', librarianController.issueBook);
router.patch('/return/:id', librarianController.returnBook);
router.get('/active-borrowings', librarianController.getActiveBorrowings);
router.get('/reservations', librarianController.getReservations);

module.exports = router;