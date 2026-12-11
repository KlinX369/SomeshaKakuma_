const mongoose = require('mongoose');
const { Book, Borrowing, Reservation, ReadingClub } = require('../models/Library');
const Staff = require('../models/Schema');
const Transaction = require('../models/Transaction');
const { notify } = require('./notificationController');

const getSchoolId = (req) => req.user.schoolId;
const FINE_PER_DAY = 10; // KES 10 per day

/* =========================================================
   EXISTING METHODS — unchanged
   ========================================================= */

// 1. Dashboard Stats
exports.getDashboardData = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    
    const totalBooks = await Book.aggregate([{ $match: { schoolId, isActive: { $ne: false } } }, { $group: { _id: null, total: { $sum: '$totalCopies' } } }]);
    const activeBorrowings = await Borrowing.countDocuments({ schoolId, status: { $in: ['Borrowed', 'Overdue'] } });
    const overdueBorrowings = await Borrowing.countDocuments({ schoolId, status: 'Overdue' });
    const activeMembers = await Staff.countDocuments({ schoolId, role: { $in: ['student', 'instructor'] } });

    const recentBorrowings = await Borrowing.find({ schoolId })
      .populate('bookId', 'title')
      .populate('userId', 'name')
      .sort({ borrowDate: -1 })
      .limit(10);

    const distribution = await Book.aggregate([
      { $match: { schoolId, isActive: { $ne: false } } },
      { $group: { _id: '$category', value: { $sum: '$totalCopies' } } },
      { $project: { name: '$_id', value: 1, _id: 0 } },
      { $sort: { value: -1 } },
      { $limit: 4 }
    ]);

    // NEW: fines + digital counts for extended dashboard
    const finesAgg = await Borrowing.aggregate([
      { $match: { schoolId, fineAmount: { $gt: 0 }, fineWaived: { $ne: true }, chargedToFees: { $ne: true } } },
      { $group: { _id: null, total: { $sum: '$fineAmount' }, count: { $sum: 1 } } },
    ]);
    const pendingReservations = await Reservation.countDocuments({ schoolId, status: 'Pending' });
    const digitalBooks = await Book.countDocuments({ schoolId, isDigital: true, isActive: { $ne: false } });

    res.status(200).json({
      stats: {
        totalBooks: totalBooks[0]?.total || 0,
        activeBorrowings,
        overdueBorrowings,
        activeMembers,
        outstandingFines: finesAgg[0]?.total || 0,
        finesCount: finesAgg[0]?.count || 0,
        pendingReservations,
        digitalBooks,
      },
      recentBorrowings: recentBorrowings.map(b => ({
        id: b._id,
        bookTitle: b.bookId?.title || 'Unknown',
        memberName: b.userId?.name || 'Unknown',
        status: b.status,
        dueDate: b.dueDate,
        fineAmount: b.fineAmount
      })),
      distribution
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to load dashboard data.' });
  }
};

// 2. Get Books (Catalog) — enhanced with search + filter
exports.getBooks = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { q, category, available, digital } = req.query;
    const query = { schoolId, isActive: { $ne: false } };
    if (category) query.category = category;
    if (digital === 'true') query.isDigital = true;
    if (available === 'true') query.availableCopies = { $gt: 0 };
    if (q) {
      const rx = new RegExp(String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ title: rx }, { author: rx }, { isbn: rx }, { barcode: rx }];
    }
    const books = await Book.find(query).sort({ title: 1 });
    res.status(200).json(books);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch books.' });
  }
};

// 3. Add Book
exports.addBook = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { title, author, isbn, category, totalCopies } = req.body;

    const book = new Book({
      schoolId, title, author, isbn, category,
      totalCopies: Number(totalCopies) || 1,
      availableCopies: Number(totalCopies) || 1,
      addedBy: req.user._id
    });
    await book.save();
    res.status(201).json({ message: 'Book added', book });
  } catch (error) {
    res.status(500).json({ message: 'Failed to add book.' });
  }
};

// 4. Get Members
exports.getMembers = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { search } = req.query;
    
    let query = { schoolId, role: { $in: ['student', 'instructor'] } };
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } }
      ];
    }

    const members = await Staff.find(query).select('name email role').limit(20);
    res.status(200).json(members);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch members.' });
  }
};

// 5. Issue Book
exports.issueBook = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { bookId, userId, durationDays } = req.body;

    const book = await Book.findOne({ _id: bookId, schoolId });
    if (!book || book.availableCopies < 1) {
      return res.status(400).json({ message: 'Book is currently out of stock.' });
    }

    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + (Number(durationDays) || 14));

    const borrowing = new Borrowing({
      schoolId, bookId, userId, dueDate, status: 'Borrowed',
      issuedBy: req.user._id,
    });
    await borrowing.save();

    book.availableCopies -= 1;
    await book.save();

    res.status(201).json({ message: 'Book issued successfully.', borrowing });
  } catch (error) {
    res.status(500).json({ message: 'Failed to issue book.' });
  }
};

// 6. Return Book (with Fine Calculation)
exports.returnBook = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { id } = req.params;

    const borrowing = await Borrowing.findOne({ _id: id, schoolId });
    if (!borrowing) return res.status(404).json({ message: 'Borrowing record not found.' });
    if (borrowing.status === 'Returned') return res.status(400).json({ message: 'Book already returned.' });

    const now = new Date();
    let fine = 0;
    if (now > borrowing.dueDate) {
      const daysLate = Math.ceil((now - borrowing.dueDate) / (1000 * 60 * 60 * 24));
      fine = daysLate * FINE_PER_DAY;
    }

    borrowing.status = 'Returned';
    borrowing.returnDate = now;
    borrowing.fineAmount = fine;
    borrowing.returnedTo = req.user._id;
    await borrowing.save();

    await Book.findByIdAndUpdate(borrowing.bookId, { $inc: { availableCopies: 1 } });

    res.status(200).json({ message: 'Book returned.', fineAmount: fine });
  } catch (error) {
    res.status(500).json({ message: 'Failed to return book.' });
  }
};

// 7. Get Active Borrowings
exports.getActiveBorrowings = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const borrowings = await Borrowing.find({ schoolId, status: { $in: ['Borrowed', 'Overdue'] } })
      .populate('bookId', 'title author')
      .populate('userId', 'name email studentId')
      .sort({ dueDate: 1 });

    res.status(200).json(borrowings);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch active borrowings.' });
  }
};

// 8. Get Reservations
exports.getReservations = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const reservations = await Reservation.find({ schoolId, status: 'Pending' })
      .populate('bookId', 'title')
      .populate('userId', 'name');
    res.status(200).json(reservations);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch reservations.' });
  }
};

/* =========================================================
   NEW METHODS (admin + librarian)
   ========================================================= */

// 9. Get single book with borrow history
exports.getBookById = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const book = await Book.findOne({ _id: req.params.id, schoolId }).lean();
    if (!book) return res.status(404).json({ message: 'Book not found.' });

    const history = await Borrowing.find({ schoolId, bookId: book._id })
      .populate('userId', 'name email studentId')
      .sort({ borrowDate: -1 })
      .limit(50)
      .lean();

    res.status(200).json({ book, history });
  } catch (error) {
    res.status(500).json({ message: 'Failed to load book.' });
  }
};

// 10. Update book
exports.updateBook = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const book = await Book.findOne({ _id: req.params.id, schoolId });
    if (!book) return res.status(404).json({ message: 'Book not found.' });

    const allowed = [
      'title', 'author', 'isbn', 'category', 'description', 'publisher',
      'publishedYear', 'language', 'coverUrl', 'shelfLocation', 'barcode',
      'tags', 'isDigital', 'digitalFileUrl', 'digitalFileType', 'digitalFileSize',
    ];
    for (const k of allowed) {
      if (req.body[k] !== undefined) book[k] = req.body[k];
    }
    if (req.body.totalCopies !== undefined) {
      const newTotal = Math.max(0, Number(req.body.totalCopies) || 0);
      const borrowed = book.totalCopies - book.availableCopies;
      if (newTotal < borrowed) {
        return res.status(400).json({ message: `Cannot reduce total below ${borrowed} copies currently on loan.` });
      }
      book.totalCopies = newTotal;
      book.availableCopies = newTotal - borrowed;
    }
    await book.save();
    res.status(200).json(book);
  } catch (error) {
    res.status(500).json({ message: 'Failed to update book.' });
  }
};

// 11. Soft-delete book
exports.deleteBook = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const book = await Book.findOne({ _id: req.params.id, schoolId });
    if (!book) return res.status(404).json({ message: 'Book not found.' });

    const active = await Borrowing.countDocuments({
      schoolId, bookId: book._id, status: { $in: ['Borrowed', 'Overdue'] },
    });
    if (active > 0) {
      return res.status(400).json({ message: `Cannot delete: ${active} copies are currently on loan.` });
    }
    book.isActive = false;
    await book.save();
    res.status(200).json({ message: 'Book removed from catalog.' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete book.' });
  }
};

// 12. Extend borrowing due date
exports.extendBorrowing = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { days } = req.body;
    const add = Math.min(Math.max(Number(days) || 7, 1), 60);

    const borrowing = await Borrowing.findOne({ _id: req.params.id, schoolId });
    if (!borrowing) return res.status(404).json({ message: 'Borrowing not found.' });
    if (borrowing.status === 'Returned') return res.status(400).json({ message: 'Already returned.' });

    borrowing.dueDate = new Date(new Date(borrowing.dueDate).getTime() + add * 24 * 60 * 60 * 1000);
    if (borrowing.status === 'Overdue') borrowing.status = 'Borrowed';
    await borrowing.save();

    res.status(200).json({ message: `Due date extended by ${add} days.`, borrowing });
  } catch (error) {
    res.status(500).json({ message: 'Failed to extend borrowing.' });
  }
};

// 13. Waive a fine
exports.waiveFine = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const borrowing = await Borrowing.findOne({ _id: req.params.id, schoolId });
    if (!borrowing) return res.status(404).json({ message: 'Borrowing not found.' });
    if (!borrowing.fineAmount || borrowing.fineAmount <= 0) {
      return res.status(400).json({ message: 'No fine on this borrowing.' });
    }
    if (borrowing.fineWaived) return res.status(400).json({ message: 'Already waived.' });
    if (borrowing.chargedToFees) return res.status(400).json({ message: 'Already charged to fees — cannot waive now.' });

    borrowing.fineWaived = true;
    borrowing.fineWaivedBy = req.user._id;
    borrowing.fineWaivedAt = new Date();
    borrowing.fineWaiverReason = String(req.body.reason || '').slice(0, 500);
    await borrowing.save();

    res.status(200).json({ message: 'Fine waived.', borrowing });
  } catch (error) {
    res.status(500).json({ message: 'Failed to waive fine.' });
  }
};

// 14. Charge fine to student fees (creates Transaction type='Charge')
exports.chargeFineToFees = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const borrowing = await Borrowing.findOne({ _id: req.params.id, schoolId })
      .populate('bookId', 'title');
    if (!borrowing) return res.status(404).json({ message: 'Borrowing not found.' });
    if (!borrowing.fineAmount || borrowing.fineAmount <= 0) {
      return res.status(400).json({ message: 'No fine to charge.' });
    }
    if (borrowing.fineWaived) return res.status(400).json({ message: 'Fine is waived.' });
    if (borrowing.chargedToFees) return res.status(400).json({ message: 'Already charged to fees.' });

    const receiptNo = `LIB-${borrowing._id}`;
    const tx = await Transaction.findOneAndUpdate(
      { receiptNo },
      {
        $setOnInsert: {
          schoolId,
          studentId: borrowing.userId,
          type: 'Charge',
          amount: borrowing.fineAmount,
          method: 'Charge',
          description: `Library fine: ${borrowing.bookId?.title || 'book'} (${borrowing._id})`,
          date: new Date(),
          status: 'Completed',
          createdBy: req.user._id,
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    borrowing.chargedToFees = true;
    borrowing.chargedTransactionId = tx._id;
    await borrowing.save();

    res.status(200).json({ message: 'Fine charged to student fees.', transaction: tx });
  } catch (error) {
    console.error('[CHARGE FINE ERROR]', error);
    res.status(500).json({ message: 'Failed to charge fine to fees.' });
  }
};

// 15. All borrowings (with filters)
exports.listBorrowings = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { status, q, from, to } = req.query;
    const query = { schoolId };
    if (status && ['Borrowed', 'Overdue', 'Returned', 'Lost'].includes(status)) query.status = status;
    if (from || to) {
      query.borrowDate = {};
      if (from) query.borrowDate.$gte = new Date(from);
      if (to) query.borrowDate.$lte = new Date(to);
    }
    const borrowings = await Borrowing.find(query)
      .populate('bookId', 'title author')
      .populate('userId', 'name email studentId')
      .sort({ borrowDate: -1 })
      .limit(500)
      .lean();

    let filtered = borrowings;
    if (q) {
      const rx = new RegExp(String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filtered = borrowings.filter(b =>
        rx.test(b.bookId?.title || '') || rx.test(b.userId?.name || '')
      );
    }
    res.status(200).json(filtered);
  } catch (error) {
    res.status(500).json({ message: 'Failed to list borrowings.' });
  }
};

// 16. Fulfil reservation → borrow
exports.fulfilReservation = async (req, res) => {
  const durationDays = Number(req.body?.durationDays ?? 14);
  if (!Number.isSafeInteger(durationDays) || durationDays < 1 || durationDays > 90) {
    return res.status(400).json({ message: 'Loan duration must be from 1 to 90 days.' });
  }

  let session;
  let borrowing;
  let reservation;
  try {
    session = await mongoose.startSession();
    const schoolId = getSchoolId(req);
    await session.withTransaction(async () => {
      reservation = await Reservation.findOne({
        _id: req.params.id,
        schoolId,
        status: 'Pending',
      }).session(session);
      if (!reservation) {
        const error = new Error('Pending reservation not found.');
        error.statusCode = 404;
        throw error;
      }

      const book = await Book.findOneAndUpdate(
        { _id: reservation.bookId, schoolId, isActive: { $ne: false }, availableCopies: { $gte: 1 } },
        { $inc: { availableCopies: -1 } },
        { returnDocument: 'after', session }
      );
      if (!book) {
        const error = new Error('No copies of this book are currently available.');
        error.statusCode = 409;
        throw error;
      }

      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + durationDays);
      [borrowing] = await Borrowing.create([{
        schoolId,
        bookId: reservation.bookId,
        userId: reservation.userId,
        dueDate,
        status: 'Borrowed',
        issuedBy: req.user._id,
      }], { session });

      reservation.status = 'Fulfilled';
      reservation.fulfilledAt = new Date();
      reservation.fulfilledBorrowingId = borrowing._id;
      reservation.decisionBy = req.user._id;
      reservation.decidedAt = new Date();
      reservation.decisionNote = 'Approved. Please collect your book from the library.';
      await reservation.save({ session });
    });
    await notify({
      schoolId: reservation.schoolId,
      recipientIds: [reservation.userId],
      recipientRole: 'student',
      type: 'library_request_decision',
      title: 'Book request approved',
      message: reservation.decisionNote,
      relatedId: reservation._id,
      link: '/student/dashboard',
    });
    return res.status(200).json({ message: 'Reservation approved and book issued.', borrowing });
  } catch (error) {
    if (!error.statusCode) console.error('[LIBRARY RESERVATION APPROVAL ERROR]', error);
    return res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : 'Failed to approve the reservation.',
    });
  } finally {
    if (session) await session.endSession();
  }
};

exports.declineReservation = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const suppliedReason = req.body?.reason;
    if (suppliedReason !== undefined && typeof suppliedReason !== 'string') {
      return res.status(400).json({ message: 'Decline reason must be text.' });
    }
    const reason = String(suppliedReason || '').trim().slice(0, 500);
    const reservation = await Reservation.findOneAndUpdate(
      { _id: req.params.id, schoolId, status: 'Pending' },
      {
        $set: {
          status: 'Declined',
          decisionBy: req.user._id,
          decidedAt: new Date(),
          decisionNote: reason || 'Your request was declined by the school library.',
        },
      },
      { returnDocument: 'after', runValidators: true }
    ).populate('bookId', 'title');
    if (!reservation) return res.status(404).json({ message: 'Pending reservation not found.' });

    await notify({
      schoolId: reservation.schoolId,
      recipientIds: [reservation.userId],
      recipientRole: 'student',
      type: 'library_request_decision',
      title: `Book request declined: ${reservation.bookId?.title || 'library book'}`,
      message: reservation.decisionNote,
      relatedId: reservation._id,
      link: '/student/dashboard',
    });
    return res.status(200).json({ message: 'Reservation declined and the student was notified.', reservation });
  } catch (error) {
    if (!error.statusCode) console.error('[LIBRARY RESERVATION DECLINE ERROR]', error);
    return res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : 'Failed to decline the reservation.',
    });
  }
};

// 17. Cancel reservation
exports.cancelReservation = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const reservation = await Reservation.findOne({ _id: req.params.id, schoolId, status: 'Pending' });
    if (!reservation) return res.status(404).json({ message: 'Reservation not found.' });

    reservation.status = 'Cancelled';
    reservation.cancelledAt = new Date();
    reservation.cancelReason = String(req.body.reason || '').slice(0, 500);
    await reservation.save();

    res.status(200).json({ message: 'Reservation cancelled.' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to cancel reservation.' });
  }
};

// 18. Members with library status
exports.getMembersWithStatus = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { search } = req.query;
    const query = { schoolId, role: { $in: ['student', 'instructor'] }, isActive: true };
    if (search) {
      const rx = new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ name: rx }, { email: rx }, { studentId: rx }];
    }
    const members = await Staff.find(query).select('name email role studentId photoUrl').limit(500).lean();
    const ids = members.map(m => m._id);

    const borrowsAgg = await Borrowing.aggregate([
      { $match: { schoolId, userId: { $in: ids } } },
      {
        $group: {
          _id: '$userId',
          active: { $sum: { $cond: [{ $in: ['$status', ['Borrowed', 'Overdue']] }, 1, 0] } },
          overdue: { $sum: { $cond: [{ $eq: ['$status', 'Overdue'] }, 1, 0] } },
          fines: { $sum: { $cond: [{ $and: [{ $gt: ['$fineAmount', 0] }, { $ne: ['$fineWaived', true] }, { $ne: ['$chargedToFees', true] }] }, '$fineAmount', 0] } },
          total: { $sum: 1 },
        },
      },
    ]);
    const byUser = new Map(borrowsAgg.map(b => [String(b._id), b]));

    const out = members.map(m => {
      const agg = byUser.get(String(m._id)) || { active: 0, overdue: 0, fines: 0, total: 0 };
      return {
        _id: m._id, name: m.name, email: m.email, role: m.role,
        admissionNumber: m.studentId, photoUrl: m.photoUrl,
        activeBorrows: agg.active, overdueBorrows: agg.overdue,
        outstandingFines: agg.fines, totalBorrows: agg.total,
      };
    });
    res.status(200).json(out);
  } catch (error) {
    res.status(500).json({ message: 'Failed to load members.' });
  }
};

// 19. Member history
exports.getMemberHistory = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const member = await Staff.findOne({ _id: req.params.userId, schoolId }).select('name email role studentId photoUrl').lean();
    if (!member) return res.status(404).json({ message: 'Member not found.' });

    const borrowings = await Borrowing.find({ schoolId, userId: member._id })
      .populate('bookId', 'title author')
      .sort({ borrowDate: -1 })
      .lean();

    res.status(200).json({ member, borrowings });
  } catch (error) {
    res.status(500).json({ message: 'Failed to load member history.' });
  }
};

// 20. All reservations (with filters)
exports.listReservations = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { status } = req.query;
    const query = { schoolId };
    if (status && ['Pending', 'Fulfilled', 'Declined', 'Cancelled', 'Expired'].includes(status)) query.status = status;
    else query.status = 'Pending';
    const rows = await Reservation.find(query)
      .populate('bookId', 'title author')
      .populate('userId', 'name email studentId')
      .sort({ reservedAt: 1 })
      .lean();
    res.status(200).json(rows);
  } catch (error) {
    res.status(500).json({ message: 'Failed to list reservations.' });
  }
};

// 21. Fines ledger
exports.listFines = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { filter } = req.query; // 'outstanding' | 'waived' | 'charged' | 'all'
    const query = { schoolId, fineAmount: { $gt: 0 } };
    if (filter === 'outstanding') { query.fineWaived = { $ne: true }; query.chargedToFees = { $ne: true }; }
    if (filter === 'waived') query.fineWaived = true;
    if (filter === 'charged') query.chargedToFees = true;

    const fines = await Borrowing.find(query)
      .populate('bookId', 'title')
      .populate('userId', 'name email studentId')
      .sort({ returnDate: -1, borrowDate: -1 })
      .limit(500)
      .lean();

    const total = fines.reduce((s, f) => s + f.fineAmount, 0);
    res.status(200).json({ fines, total });
  } catch (error) {
    res.status(500).json({ message: 'Failed to load fines.' });
  }
};

// 22. Mark overdue (cron helper — can also be called by admin)
exports.markOverdue = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const now = new Date();
    const result = await Borrowing.updateMany(
      { schoolId, status: 'Borrowed', dueDate: { $lt: now } },
      { $set: { status: 'Overdue' } }
    );
    res.status(200).json({ message: `Marked ${result.modifiedCount} as overdue.` });
  } catch (error) {
    res.status(500).json({ message: 'Failed to mark overdue.' });
  }
};

// 23. Reports
exports.getInventoryReport = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const byCategory = await Book.aggregate([
      { $match: { schoolId, isActive: { $ne: false } } },
      {
        $group: {
          _id: '$category',
          titles: { $sum: 1 },
          totalCopies: { $sum: '$totalCopies' },
          available: { $sum: '$availableCopies' },
        },
      },
      { $sort: { totalCopies: -1 } },
    ]);
    res.status(200).json({ byCategory });
  } catch (error) {
    res.status(500).json({ message: 'Failed to generate inventory report.' });
  }
};

exports.getOverdueReport = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const now = new Date();
    const overdue = await Borrowing.find({ schoolId, status: 'Overdue' })
      .populate('bookId', 'title')
      .populate('userId', 'name email studentId guardianPhone')
      .sort({ dueDate: 1 })
      .lean();
    const withDays = overdue.map(o => ({
      ...o,
      daysOverdue: Math.max(1, Math.ceil((now - new Date(o.dueDate)) / (1000 * 60 * 60 * 24))),
    }));
    res.status(200).json({ overdue: withDays });
  } catch (error) {
    res.status(500).json({ message: 'Failed to generate overdue report.' });
  }
};