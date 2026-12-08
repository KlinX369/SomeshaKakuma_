const assert = require('node:assert/strict');
const test = require('node:test');
const Schema = require('../models/Schema');
const controller = require('../controllers/schAdminController');

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test('school admins can update a student admission date after enrollment', async (t) => {
  const originalFindOne = Schema.findOne;
  let saved = false;
  const student = {
    _id: 'student-id',
    schoolId: 'school-id',
    role: 'student',
    email: 'student@example.org',
    classId: null,
    streamId: null,
    async save() { saved = true; },
  };
  Schema.findOne = async () => student;
  t.after(() => { Schema.findOne = originalFindOne; });

  const res = response();
  await controller.updateUser({
    user: { schoolId: 'school-id' },
    params: { id: 'student-id' },
    body: { admissionDate: '2026-03-08' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(saved, true);
  assert.equal(student.admissionDate.toISOString(), '2026-03-08T00:00:00.000Z');
});

test('student profile edits reject malformed dates without saving', async (t) => {
  const originalFindOne = Schema.findOne;
  let saved = false;
  Schema.findOne = async () => ({
    _id: 'student-id',
    schoolId: 'school-id',
    role: 'student',
    email: 'student@example.org',
    classId: null,
    streamId: null,
    async save() { saved = true; },
  });
  t.after(() => { Schema.findOne = originalFindOne; });

  const res = response();
  await controller.updateUser({
    user: { schoolId: 'school-id' },
    params: { id: 'student-id' },
    body: { dateOfBirth: '2026-02-31' },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(saved, false);
});
