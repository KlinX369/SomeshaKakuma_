const { Book, Borrowing, Reservation, ReadingClub } = require('../models/Library');
const Staff = require('../models/Schema');

const getSchoolId = (req) => req.user.schoolId;
const FINE_PER_DAY = 10; // KES 10 per day

// 1. Dashboard Stats
exports.getDashboardData = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    
    const totalBooks = await Book.aggregate([{ $match: { schoolId } }, { $group: { _id: null, total: { $sum: '$totalCopies' } } }]);
    const activeBorrowings = await Borrowing.countDocuments({ schoolId, status: { $in: ['Borrowed', 'Overdue'] } });
    const overdueBorrowings = await Borrowing.countDocuments({ schoolId, status: 'Overdue' });
    const activeMembers = await Staff.countDocuments({ schoolId, role: { $in: ['student', 'instructor'] } });

    // Recent borrowings for the table
    const recentBorrowings = await Borrowing.find({ schoolId })
      .populate('bookId', 'title')
      .populate('userId', 'name')
      .sort({ borrowDate: -1 })
      .limit(10);

    // Category distribution
    const distribution = await Book.aggregate([
      { $match: { schoolId } },
      { $group: { _id: '$category', value: { $sum: '$totalCopies' } } },
      { $project: { name: '$_id', value: 1, _id: 0 } },
      { $sort: { value: -1 } },
      { $limit: 4 }
    ]);

    res.status(200).json({
      stats: {
        totalBooks: totalBooks[0]?.total || 0,
        activeBorrowings,
        overdueBorrowings,
        activeMembers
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

// 2. Get Books (Catalog)
exports.getBooks = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const books = await Book.find({ schoolId }).sort({ title: 1 });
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

// 4. Get Members (Search Students/Instructors)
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
      schoolId, bookId, userId, dueDate, status: 'Borrowed'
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
    await borrowing.save();

    await Book.findByIdAndUpdate(borrowing.bookId, { $inc: { availableCopies: 1 } });

    res.status(200).json({ message: 'Book returned.', fineAmount: fine });
  } catch (error) {
    res.status(500).json({ message: 'Failed to return book.' });
  }
};

// 7. Get Active Borrowings (For Circulation Tab)
exports.getActiveBorrowings = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const borrowings = await Borrowing.find({ schoolId, status: { $in: ['Borrowed', 'Overdue'] } })
      .populate('bookId', 'title')
      .populate('userId', 'name email')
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