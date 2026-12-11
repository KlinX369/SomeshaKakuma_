const mongoose = require('mongoose');
const { Book, Borrowing, Reservation } = require('../models/Library');

const ACTIVE_LOAN_STATUSES = ['Borrowed', 'Overdue'];
const MAX_PAGE_SIZE = 50;

const getSchoolId = (req) => req.user?.schoolId;
const getStudentId = (req) => req.user?._id || req.user?.id;
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function isValidIdentity(value) {
  return mongoose.isValidObjectId(value);
}

function reportError(label, error, res) {
  console.error(`[STUDENT_LIBRARY_${label}]`, error);
  return res.status(500).json({ message: 'Unable to complete the library request.' });
}

exports.listBooks = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!isValidIdentity(schoolId)) {
      return res.status(403).json({ message: 'Your account is not assigned to a school.' });
    }

    const requestedPage = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(Number(req.query.limit) || 24)));
    const queryText = String(req.query.q || '').trim().slice(0, 100);
    const filter = { schoolId, isActive: { $ne: false } };
    if (queryText) {
      const search = new RegExp(escapeRegex(queryText), 'i');
      filter.$or = [
        { title: search },
        { author: search },
        { category: search },
        { isbn: search },
      ];
    }

    const total = await Book.countDocuments(filter);
    const pages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(requestedPage, pages);
    const books = await Book.find(filter)
      .select('title author category description coverUrl isDigital availableCopies')
      .sort({ title: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    return res.status(200).json({ books, page, pages, total });
  } catch (error) {
    return reportError('LIST_BOOKS', error, res);
  }
};

exports.getDigitalAccess = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!isValidIdentity(schoolId)) {
      return res.status(403).json({ message: 'Your account is not assigned to a school.' });
    }
    if (!isValidIdentity(req.params.id)) {
      return res.status(400).json({ message: 'Book ID is invalid.' });
    }

    const book = await Book.findOne({
      _id: req.params.id,
      schoolId,
      isActive: { $ne: false },
      isDigital: true,
    }).select('digitalFileUrl');
    if (!book) return res.status(404).json({ message: 'Digital book not found in your school library.' });

    let url;
    try {
      url = new URL(String(book.digitalFileUrl || ''));
    } catch (_error) {
      return res.status(400).json({ message: 'This digital book does not have a valid HTTPS link.' });
    }
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) {
      return res.status(400).json({ message: 'This digital book does not have a valid HTTPS link.' });
    }

    return res.status(200).json({ url: url.toString() });
  } catch (error) {
    return reportError('DIGITAL_ACCESS', error, res);
  }
};

exports.listMyLoans = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const studentId = getStudentId(req);
    if (!isValidIdentity(schoolId) || !isValidIdentity(studentId)) {
      return res.status(403).json({ message: 'Your account is not assigned to a school.' });
    }

    const loans = await Borrowing.find({ schoolId, userId: studentId })
      .populate('bookId', 'title author')
      .sort({ createdAt: -1, _id: -1 })
      .lean();
    return res.status(200).json({ loans });
  } catch (error) {
    return reportError('LIST_LOANS', error, res);
  }
};

exports.listMyReservations = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const studentId = getStudentId(req);
    if (!isValidIdentity(schoolId) || !isValidIdentity(studentId)) {
      return res.status(403).json({ message: 'Your account is not assigned to a school.' });
    }

    const reservations = await Reservation.find({ schoolId, userId: studentId })
      .populate('bookId', 'title author')
      .sort({ reservedAt: -1, _id: -1 })
      .lean();
    return res.status(200).json({ reservations });
  } catch (error) {
    return reportError('LIST_RESERVATIONS', error, res);
  }
};

exports.requestBook = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const studentId = getStudentId(req);
    const bookId = req.body?.bookId;
    if (!isValidIdentity(schoolId) || !isValidIdentity(studentId)) {
      return res.status(403).json({ message: 'Your account is not assigned to a school.' });
    }
    if (!isValidIdentity(bookId)) {
      return res.status(400).json({ message: 'A valid book ID is required.' });
    }

    const book = await Book.findOne({
      _id: bookId,
      schoolId,
      isActive: { $ne: false },
    }).select('_id isDigital');
    if (!book) return res.status(404).json({ message: 'Book not found in your school library.' });
    if (book.isDigital) {
      return res.status(400).json({ message: 'Digital books do not need a physical-book request.' });
    }

    const [activeLoan, pendingRequest] = await Promise.all([
      Borrowing.findOne({ schoolId, userId: studentId, bookId, status: { $in: ACTIVE_LOAN_STATUSES } })
        .select('_id'),
      Reservation.findOne({ schoolId, userId: studentId, bookId, status: 'Pending' })
        .select('_id'),
    ]);
    if (activeLoan) return res.status(409).json({ message: 'You already have an active loan for this book.' });
    if (pendingRequest) return res.status(409).json({ message: 'You already have a pending request for this book.' });

    const reservation = await Reservation.create({
      schoolId,
      userId: studentId,
      bookId,
      status: 'Pending',
    });
    return res.status(201).json({ message: 'Book request submitted.', reservation });
  } catch (error) {
    return reportError('REQUEST_BOOK', error, res);
  }
};

exports.cancelMyRequest = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const studentId = getStudentId(req);
    if (!isValidIdentity(schoolId) || !isValidIdentity(studentId)) {
      return res.status(403).json({ message: 'Your account is not assigned to a school.' });
    }
    if (!isValidIdentity(req.params.id)) {
      return res.status(400).json({ message: 'Request ID is invalid.' });
    }

    const reservation = await Reservation.findOneAndUpdate(
      { _id: req.params.id, schoolId, userId: studentId, status: 'Pending' },
      { $set: { status: 'Cancelled', cancelledAt: new Date(), cancelReason: 'Cancelled by student' } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!reservation) {
      return res.status(404).json({ message: 'Pending request not found in your account.' });
    }
    return res.status(200).json({ message: 'Book request cancelled.', reservation });
  } catch (error) {
    return reportError('CANCEL_REQUEST', error, res);
  }
};
