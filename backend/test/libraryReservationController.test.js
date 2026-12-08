const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const { Book, Borrowing, Reservation } = require('../models/Library');
const Notification = require('../models/Notification');
const controller = require('../controllers/librarianController');

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

function installSessionMock(t) {
  const original = mongoose.startSession;
  let ended = false;
  mongoose.startSession = async () => ({
    withTransaction: async (callback) => callback(),
    endSession: async () => { ended = true; },
  });
  t.after(() => { mongoose.startSession = original; });
  return () => ended;
}

test('reservation approval atomically issues one available copy and notifies the student', async (t) => {
  const originals = {
    reservationFindOne: Reservation.findOne,
    bookFindOneAndUpdate: Book.findOneAndUpdate,
    borrowingCreate: Borrowing.create,
    notificationInsertMany: Notification.insertMany,
  };
  const ended = installSessionMock(t);
  const reservation = {
    _id: 'reservation-id',
    schoolId: 'school-id',
    bookId: 'book-id',
    userId: 'student-id',
    status: 'Pending',
    async save() {},
  };
  let inventoryFilter;
  let notification;
  let borrowingDocument;
  Reservation.findOne = (filter) => ({
    session: async () => {
      assert.equal(filter.status, 'Pending');
      return reservation;
    },
  });
  Book.findOneAndUpdate = async (filter, update, options) => {
    inventoryFilter = filter;
    assert.equal(update.$inc.availableCopies, -1);
    assert.ok(options.session);
    return { _id: 'book-id' };
  };
  Borrowing.create = async ([document], options) => {
    assert.ok(options.session);
    borrowingDocument = { _id: 'borrowing-id', ...document };
    return [borrowingDocument];
  };
  Notification.insertMany = async (items) => { notification = items[0]; };
  t.after(() => {
    Reservation.findOne = originals.reservationFindOne;
    Book.findOneAndUpdate = originals.bookFindOneAndUpdate;
    Borrowing.create = originals.borrowingCreate;
    Notification.insertMany = originals.notificationInsertMany;
  });

  const res = response();
  await controller.fulfilReservation({
    user: { _id: 'librarian-id', schoolId: 'school-id' },
    params: { id: 'reservation-id' },
    body: { durationDays: 14 },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(inventoryFilter.availableCopies.$gte, 1);
  assert.equal(reservation.status, 'Fulfilled');
  assert.equal(reservation.fulfilledBorrowingId, 'borrowing-id');
  assert.equal(borrowingDocument.issuedBy, 'librarian-id');
  assert.equal(notification.recipientId, 'student-id');
  assert.equal(notification.type, 'library_request_decision');
  assert.equal(ended(), true);
});

test('reservation approval does not issue when no inventory remains', async (t) => {
  const originals = {
    reservationFindOne: Reservation.findOne,
    bookFindOneAndUpdate: Book.findOneAndUpdate,
    borrowingCreate: Borrowing.create,
  };
  const ended = installSessionMock(t);
  const reservation = {
    _id: 'reservation-id',
    schoolId: 'school-id',
    bookId: 'book-id',
    userId: 'student-id',
    status: 'Pending',
  };
  Reservation.findOne = () => ({ session: async () => reservation });
  Book.findOneAndUpdate = async () => null;
  let created = false;
  Borrowing.create = async () => { created = true; };
  t.after(() => {
    Reservation.findOne = originals.reservationFindOne;
    Book.findOneAndUpdate = originals.bookFindOneAndUpdate;
    Borrowing.create = originals.borrowingCreate;
  });

  const res = response();
  await controller.fulfilReservation({
    user: { _id: 'librarian-id', schoolId: 'school-id' },
    params: { id: 'reservation-id' },
    body: {},
  }, res);

  assert.equal(res.statusCode, 409);
  assert.equal(reservation.status, 'Pending');
  assert.equal(created, false);
  assert.equal(ended(), true);
});

test('reservation decline persists feedback and sends it to the requesting student', async (t) => {
  const originalFindOneAndUpdate = Reservation.findOneAndUpdate;
  const originalInsertMany = Notification.insertMany;
  let update;
  let notification;
  const reservation = {
    _id: 'reservation-id',
    schoolId: 'school-id',
    userId: 'student-id',
    decisionNote: 'Unavailable',
    bookId: { title: 'The Book' },
  };
  Reservation.findOneAndUpdate = (filter, updateDocument) => {
    update = { filter, updateDocument };
    return { populate: async () => reservation };
  };
  Notification.insertMany = async (items) => { notification = items[0]; };
  t.after(() => {
    Reservation.findOneAndUpdate = originalFindOneAndUpdate;
    Notification.insertMany = originalInsertMany;
  });

  const res = response();
  await controller.declineReservation({
    user: { _id: 'librarian-id', schoolId: 'school-id' },
    params: { id: 'reservation-id' },
    body: { reason: 'Unavailable' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(update.filter.status, 'Pending');
  assert.equal(update.updateDocument.$set.status, 'Declined');
  assert.equal(update.updateDocument.$set.decisionBy, 'librarian-id');
  assert.equal(notification.recipientId, 'student-id');
  assert.equal(notification.message, 'Unavailable');
});
