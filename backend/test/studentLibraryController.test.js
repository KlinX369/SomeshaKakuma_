const assert = require('node:assert/strict');
const test = require('node:test');
const { Book, Borrowing, Reservation } = require('../models/Library');
const controller = require('../controllers/studentLibraryController');

const schoolId = '64b000000000000000000001';
const studentId = '64b000000000000000000002';
const bookId = '64b000000000000000000003';

const response = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
  set() {
    return this;
  },
});

const selectResult = (value) => ({ select: async () => value });

function stubModels(t, replacements) {
  const originals = new Map();
  for (const [model, methods] of replacements) {
    originals.set(model, {});
    for (const [name, implementation] of Object.entries(methods)) {
      originals.get(model)[name] = model[name];
      model[name] = implementation;
    }
  }
  t.after(() => {
    for (const [model, methods] of replacements) {
      for (const name of Object.keys(methods)) model[name] = originals.get(model)[name];
    }
  });
}

test('student book requests use the authenticated school and student, not client identifiers', async (t) => {
  let created;
  stubModels(t, [
    [Book, { findOne: (filter) => {
      assert.equal(String(filter.schoolId), schoolId);
      assert.equal(String(filter._id), bookId);
      return selectResult({ _id: bookId, isDigital: false });
    } }],
    [Borrowing, { findOne: () => selectResult(null) }],
    [Reservation, {
      findOne: () => selectResult(null),
      create: async (document) => {
        created = document;
        return { _id: 'request-id', ...document };
      },
    }],
  ]);
  const res = response();

  await controller.requestBook({
    user: { id: studentId, schoolId },
    body: { bookId, userId: '64b000000000000000000099', schoolId: '64b000000000000000000098' },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(String(created.schoolId), schoolId);
  assert.equal(String(created.userId), studentId);
  assert.equal(String(created.bookId), bookId);
  assert.equal(created.status, 'Pending');
});

test('student cannot request a book that is outside their school', async (t) => {
  stubModels(t, [
    [Book, { findOne: () => selectResult(null) }],
  ]);
  const res = response();

  await controller.requestBook({ user: { id: studentId, schoolId }, body: { bookId } }, res);

  assert.equal(res.statusCode, 404);
  assert.match(res.body.message, /school library/);
});

test('digital book access rejects unsafe schemes and returns HTTPS links only', async (t) => {
  let url = 'javascript:alert(1)';
  stubModels(t, [
    [Book, { findOne: () => selectResult({ isDigital: true, digitalFileUrl: url }) }],
  ]);
  const req = { user: { schoolId }, params: { id: bookId }, protocol: 'https', get: () => 'school.example' };
  const denied = response();
  await controller.getDigitalAccess(req, denied);
  assert.equal(denied.statusCode, 400);

  url = 'https://books.example/reader/lesson.pdf';
  const allowed = response();
  await controller.getDigitalAccess(req, allowed);
  assert.equal(allowed.statusCode, 200);
  assert.equal(allowed.body.url, url);
});

test('student request cancellation is scoped to the authenticated student and school', async (t) => {
  let filter;
  let update;
  stubModels(t, [
    [Reservation, {
      findOneAndUpdate: async (query, changes) => {
        filter = query;
        update = changes;
        return null;
      },
    }],
  ]);
  const res = response();

  await controller.cancelMyRequest({
    user: { id: studentId, schoolId },
    params: { id: '64b000000000000000000004' },
  }, res);

  assert.equal(res.statusCode, 404);
  assert.equal(String(filter.schoolId), schoolId);
  assert.equal(String(filter.userId), studentId);
  assert.equal(filter.status, 'Pending');
  assert.equal(update.$set.status, 'Cancelled');
});
