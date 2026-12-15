const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const Schema = require('../models/Schema');
const Class = require('../models/Class');
const ClassStream = require('../models/ClassStream');
const createSampleXlsx = require('../test-support/createSampleXlsx');
const emailUtils = require('../utils/sendEmail');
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
