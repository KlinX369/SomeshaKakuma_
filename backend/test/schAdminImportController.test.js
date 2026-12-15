const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const test = require('node:test');
const mongoose = require('mongoose');
const Schema = require('../models/Schema');
const School = require('../models/School');
const Class = require('../models/Class');
const ClassStream = require('../models/ClassStream');
const ClassSubject = require('../models/ClassSubject');
const Subject = require('../models/Subject');
const Enrollment = require('../models/Enrollment');
const createSampleXlsx = require('../test-support/createSampleXlsx');
const emailUtils = require('../utils/sendEmail');
const emailOutboxService = require('../services/emailOutboxService');
const smsService = require('../utils/sendSMS');
emailUtils.sendSecurityEmail = async () => {};
const controller = require('../controllers/schAdminController');

function responseCapture() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('student import preview returns headers and automatic field mapping', async (t) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'sch-admin-import-preview-'));
  const filePath = path.join(directory, 'students.xlsx');
  createSampleXlsx(filePath, [
    ['Full name', 'Admission number', 'Class', 'Stream', 'Guardian name', 'Guardian phone'],
    ['Amina Student', 'ADM-001', 'Form 1', 'East', 'Parent One', '+254700000001'],
  ]);
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));

  const res = responseCapture();
  await controller.previewUserImport({
    user: { schoolId: '64b000000000000000000001' },
    body: { type: 'student' },
    file: { originalname: 'students.xlsx', path: filePath },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.rowCount, 1);
  assert.equal(res.body.suggestedMapping.name, 'Full name');
  assert.equal(res.body.suggestedMapping.admissionNumber, 'Admission number');
  await assert.rejects(fs.promises.access(filePath), { code: 'ENOENT' });
});

test('student import dry-run validates class and stream references without creating records', async (t) => {
  const originals = {
    classFind: Class.find,
    streamFind: ClassStream.find,
    userFind: Schema.find,
  };
  Class.find = () => ({
    select() { return this; },
    lean: async () => [{ _id: 'class-1', name: 'Form 1' }],
  });
  ClassStream.find = () => ({
    select() { return this; },
    lean: async () => [{ _id: 'stream-1', classId: 'class-1', name: 'East' }],
  });
  Schema.find = () => ({
    select() { return this; },
    lean: async () => [],
  });
  t.after(() => {
    Class.find = originals.classFind;
    ClassStream.find = originals.streamFind;
    Schema.find = originals.userFind;
  });

  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'sch-admin-import-dry-run-'));
  const filePath = path.join(directory, 'students.xlsx');
  createSampleXlsx(filePath, [
    ['Full name', 'Admission number', 'Class', 'Stream', 'Guardian name', 'Guardian phone'],
    ['Amina Student', 'ADM-001', 'Form 1', 'East', 'Parent One', '+254700000001'],
  ]);
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));

  const mapping = {
    name: 'Full name',
    admissionNumber: 'Admission number',
    className: 'Class',
    streamName: 'Stream',
    guardianName: 'Guardian name',
    guardianPhone: 'Guardian phone',
  };
  const res = responseCapture();
  await controller.importUsers({
    user: { schoolId: '64b000000000000000000001' },
    body: { type: 'student', dryRun: 'true', mapping: JSON.stringify(mapping) },
    file: { originalname: 'students.xlsx', path: filePath },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.dryRun, true);
  assert.equal(res.body.summary.valid, 1);
  assert.equal(res.body.summary.invalid, 0);
  assert.equal(res.body.results[0].status, 'valid');
});

test('student import creates ten synthetic students with atomic enrollments and secretless invitations', async (t) => {
  const originals = {
    classFind: Class.find,
    streamFind: ClassStream.find,
    classFindOne: Class.findOne,
    streamFindOne: ClassStream.findOne,
    schemaFind: Schema.find,
    schemaFindOne: Schema.findOne,
    schemaSave: Schema.prototype.save,
    schoolFindById: School.findById,
    subjectFind: Subject.find,
    classSubjectFind: ClassSubject.find,
    enrollmentFindOneAndUpdate: Enrollment.findOneAndUpdate,
    startSession: mongoose.startSession,
    enqueueEmail: emailOutboxService.enqueueEmail,
    invalidateInvitations: emailOutboxService.invalidatePendingStudentInvitations,
    sendSMS: smsService.sendSMS,
  };
  const schoolId = '64b000000000000000000001';
  const classId = '64b000000000000000000002';
  const streamId = '64b000000000000000000003';
  const compulsorySubjectId = '64b000000000000000000004';
  const createdStudents = [];
  const enrollments = [];
  const saveSessions = [];
  const queuedInvitations = [];
  const makeQuery = (result) => ({
    select() { return this; },
    lean: async () => result,
  });
  Class.find = () => makeQuery([{ _id: classId, name: 'Form 1' }]);
  ClassStream.find = () => makeQuery([{ _id: streamId, classId, name: 'East' }]);
  Class.findOne = async () => ({ _id: classId, name: 'Form 1' });
  ClassStream.findOne = async () => ({ _id: streamId, name: 'East' });
  Schema.find = () => makeQuery([]);
  Schema.findOne = async () => null;
  Schema.prototype.save = async function save(options = {}) {
    createdStudents.push(this);
    saveSessions.push(options.session);
    return this;
  };
  School.findById = async () => ({
    name: 'Synthetic School',
    code: 'SYNTH',
    emailDomain: 'synthetic.test',
  });
  Subject.find = () => makeQuery([{ _id: compulsorySubjectId }]);
  ClassSubject.find = () => makeQuery([]);
  Enrollment.findOneAndUpdate = async (filter, update, options) => {
    enrollments.push({ filter, update, options });
    return { _id: `enrollment-${enrollments.length}` };
  };
  mongoose.startSession = async () => ({
    withTransaction: async (callback) => callback(),
    endSession: async () => {},
  });
  emailOutboxService.enqueueEmail = async (message) => {
    queuedInvitations.push(message);
    if (message.recipient === 'guardian5@example.test') throw new Error('synthetic delivery failure');
    return { status: 'pending' };
  };
  emailOutboxService.invalidatePendingStudentInvitations = async () => {};
  smsService.sendSMS = async () => ({ ok: true, mocked: true });
  t.after(() => {
    Class.find = originals.classFind;
    ClassStream.find = originals.streamFind;
    Class.findOne = originals.classFindOne;
    ClassStream.findOne = originals.streamFindOne;
    Schema.find = originals.schemaFind;
    Schema.findOne = originals.schemaFindOne;
    Schema.prototype.save = originals.schemaSave;
    School.findById = originals.schoolFindById;
    Subject.find = originals.subjectFind;
    ClassSubject.find = originals.classSubjectFind;
    Enrollment.findOneAndUpdate = originals.enrollmentFindOneAndUpdate;
    mongoose.startSession = originals.startSession;
    emailOutboxService.enqueueEmail = originals.enqueueEmail;
    emailOutboxService.invalidatePendingStudentInvitations = originals.invalidateInvitations;
    smsService.sendSMS = originals.sendSMS;
  });

  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'sch-admin-student-import-'));
  const filePath = path.join(directory, 'synthetic-students.csv');
  const rows = [
    'Full name,Admission number,Class,Stream,Guardian name,Guardian phone,Guardian email,Personal email',
    ...Array.from({ length: 10 }, (_, index) => (
      `Synthetic Student ${index + 1},SYN-${String(index + 1).padStart(3, '0')},Form 1,East,` +
      `Synthetic Guardian ${index + 1},+2547000000${String(index + 1).padStart(2, '0')},` +
      `guardian${index + 1}@example.test,student${index + 1}@example.test`
    )),
  ];
  await fs.promises.writeFile(filePath, rows.join('\n'), 'utf8');
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));

  const mapping = {
    name: 'Full name',
    admissionNumber: 'Admission number',
    className: 'Class',
    streamName: 'Stream',
    guardianName: 'Guardian name',
    guardianPhone: 'Guardian phone',
    guardianEmail: 'Guardian email',
    personalEmail: 'Personal email',
  };
  const res = responseCapture();
  await controller.importUsers({
    user: { schoolId },
    body: { type: 'student', mapping: JSON.stringify(mapping) },
    file: { originalname: 'synthetic-students.csv', path: filePath },
  }, res);

  assert.equal(res.statusCode, 201, JSON.stringify(res.body));
  assert.deepEqual(res.body.summary, { total: 10, valid: 10, invalid: 0, created: 10, failed: 0 });
  assert.equal(createdStudents.length, 10);
  assert.equal(enrollments.length, 10);
  assert.equal(queuedInvitations.length, 20);
  assert.equal(res.body.credentials, undefined);
  assert.equal(res.body.results[0].credentials.password, undefined);
  assert.equal(res.body.results[0].credentials.loginEmail, createdStudents[0].email);
  assert.equal(res.body.results[0].accountId, String(createdStudents[0]._id));
  assert.ok(enrollments[0].options.session);
  assert.equal(saveSessions[0], enrollments[0].options.session);
  assert.deepEqual(enrollments[0].update.$set.enrolledSubjectIds, [compulsorySubjectId]);
  assert.equal(createdStudents[0].password, null);
  assert.match(createdStudents[0].invitationTokenHash, /^[a-f0-9]{64}$/);
  assert.equal(res.body.results[4].delivery.status, 'partial');
  assert.ok(res.body.results[4].delivery.channels.some((channel) => channel.status === 'failed'));
  await assert.rejects(fs.promises.access(filePath), { code: 'ENOENT' });
});

test('student dry-run flags duplicate admissions and malformed required fields in a ten-row workbook', async (t) => {
  const originals = {
    classFind: Class.find,
    streamFind: ClassStream.find,
    userFind: Schema.find,
  };
  Class.find = () => ({
    select() { return this; },
    lean: async () => [{ _id: 'class-1', name: 'Form 1' }],
  });
  ClassStream.find = () => ({
    select() { return this; },
    lean: async () => [{ _id: 'stream-1', classId: 'class-1', name: 'East' }],
  });
  Schema.find = () => ({
    select() { return this; },
    lean: async () => [],
  });
  t.after(() => {
    Class.find = originals.classFind;
    ClassStream.find = originals.streamFind;
    Schema.find = originals.userFind;
  });

  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'sch-admin-import-mixed-'));
  const filePath = path.join(directory, 'mixed-students.csv');
  const records = Array.from({ length: 10 }, (_, index) => [
    `Synthetic Student ${index + 1}`,
    index === 1 ? 'SYN-001' : `SYN-${String(index + 1).padStart(3, '0')}`,
    'Form 1',
    'East',
    index === 2 ? '' : `Guardian ${index + 1}`,
    `+2547000000${String(index + 1).padStart(2, '0')}`,
  ]);
  const csv = [
    'Full name,Admission number,Class,Stream,Guardian name,Guardian phone',
    ...records.map((record) => record.join(',')),
  ].join('\n');
  await fs.promises.writeFile(filePath, csv, 'utf8');
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));

  const mapping = {
    name: 'Full name',
    admissionNumber: 'Admission number',
    className: 'Class',
    streamName: 'Stream',
    guardianName: 'Guardian name',
    guardianPhone: 'Guardian phone',
  };
  const res = responseCapture();
  await controller.importUsers({
    user: { schoolId: '64b000000000000000000001' },
    body: { type: 'student', dryRun: 'true', mapping: JSON.stringify(mapping) },
    file: { originalname: 'mixed-students.csv', path: filePath },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.summary, { total: 10, valid: 8, invalid: 2, created: 0, failed: 0 });
  assert.ok(res.body.results[1].errors.some((message) => message.includes('Admission number already exists')));
  assert.ok(res.body.results[2].errors.some((message) => message.includes('Guardian name is required')));
});

test('resending a student invitation rotates the token and reports delivery without returning secrets', async (t) => {
  const originals = {
    findOne: Schema.findOne,
    schoolFindOne: School.findOne,
    save: Schema.prototype.save,
    enqueueEmail: emailOutboxService.enqueueEmail,
    invalidateInvitations: emailOutboxService.invalidatePendingStudentInvitations,
    sendSMS: smsService.sendSMS,
  };
  const student = {
    _id: '64b000000000000000000010',
    name: 'Synthetic Student',
    email: 'synthetic.student@synthetic.test',
    schoolId: '64b000000000000000000001',
    personalEmail: 'student@example.test',
    guardianEmail: 'guardian@example.test',
    guardianPhone: '+254700000001',
    studentPhone: '',
    invitationTokenHash: 'old-token-hash',
    invitationExpiresAt: new Date(Date.now() - 1000),
    save: async () => {},
  };
  let invalidatedUserId;
  const queued = [];
  Schema.findOne = async () => student;
  School.findOne = () => ({
    select() { return this; },
    lean: async () => ({ name: 'Synthetic School' }),
  });
  emailOutboxService.invalidatePendingStudentInvitations = async (userId) => {
    invalidatedUserId = userId;
  };
  emailOutboxService.enqueueEmail = async (message) => {
    queued.push(message);
    return { status: 'pending' };
  };
  smsService.sendSMS = async () => ({ ok: true, mocked: true });
  t.after(() => {
    Schema.findOne = originals.findOne;
    School.findOne = originals.schoolFindOne;
    Schema.prototype.save = originals.save;
    emailOutboxService.enqueueEmail = originals.enqueueEmail;
    emailOutboxService.invalidatePendingStudentInvitations = originals.invalidateInvitations;
    smsService.sendSMS = originals.sendSMS;
  });

  const res = responseCapture();
  await controller.resendStudentInvitation({
    user: { schoolId: '64b000000000000000000001' },
    params: { id: student._id },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(invalidatedUserId, student._id);
  assert.notEqual(student.invitationTokenHash, 'old-token-hash');
  assert.equal(student.invitationTokenHash, crypto.createHash('sha256').update(queued[0].payload.token).digest('hex'));
  assert.equal(queued.length, 2);
  assert.equal(res.body.delivery.status, 'queued');
  assert.equal(res.body.credentials, undefined);
  assert.equal(JSON.stringify(res.body).includes(queued[0].payload.token), false);
});

test('staff import creates valid accounts, reports credentials, and removes the upload', async (t) => {
  const originals = {
    findOne: Schema.findOne,
    find: Schema.find,
    save: Schema.prototype.save,
  };
  Schema.findOne = async () => null;
  Schema.find = () => ({
    select() { return this; },
    lean: async () => [],
  });
  Schema.prototype.save = async function save() {
    this._id = 'created-user';
    return this;
  };
  t.after(() => {
    Schema.findOne = originals.findOne;
    Schema.find = originals.find;
    Schema.prototype.save = originals.save;
  });

  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'sch-admin-staff-import-'));
  const filePath = path.join(directory, 'staff.csv');
  await fs.promises.writeFile(
    filePath,
    'Full name,Email,Role\nAlex Teacher,alex@example.test,instructor\n',
    'utf8'
  );
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));

  const res = responseCapture();
  await controller.importUsers({
    user: { schoolId: '64b000000000000000000001' },
    body: {
      type: 'staff',
      mapping: JSON.stringify({ name: 'Full name', email: 'Email', role: 'Role' }),
    },
    file: { originalname: 'staff.csv', path: filePath },
  }, res);

  assert.equal(res.statusCode, 201, JSON.stringify(res.body));
  assert.equal(res.body.summary.created, 1);
  assert.equal(res.body.results[0].status, 'created');
  assert.equal(res.body.results[0].credentials.loginEmail, 'alex@example.test');
  assert.equal(res.body.results[0].delivery.status, 'sent');
  await assert.rejects(fs.promises.access(filePath), { code: 'ENOENT' });
});
