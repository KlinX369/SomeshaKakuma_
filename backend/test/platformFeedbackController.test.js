const assert = require('node:assert/strict');
const test = require('node:test');
const PlatformFeedbackReport = require('../models/PlatformFeedbackReport');
const controller = require('../controllers/platformFeedbackController');

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('feedback reports reject missing detail before writing', async (t) => {
  const originalCreate = PlatformFeedbackReport.create;
  let createCalled = false;
  PlatformFeedbackReport.create = async () => { createCalled = true; };
  t.after(() => { PlatformFeedbackReport.create = originalCreate; });

  const res = response();
  await controller.createReport({
    user: { _id: 'learner-id', name: 'Learner', email: 'learner@example.test', role: 'individual' },
    body: { category: 'bug', title: 'Video issue', description: 'It fails.' },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /at least 20 characters/i);
  assert.equal(createCalled, false);
});

test('feedback reports store trusted reporter identity and bounded diagnostics', async (t) => {
  const originalCreate = PlatformFeedbackReport.create;
  let fields;
  PlatformFeedbackReport.create = async (value) => {
    fields = value;
    return { _id: 'report-id', status: 'open', createdAt: new Date('2026-01-01T00:00:00Z') };
  };
  t.after(() => { PlatformFeedbackReport.create = originalCreate; });

  const res = response();
  await controller.createReport({
    user: { _id: 'learner-id', name: 'Learner', email: 'learner@example.test', role: 'individual' },
    body: {
      category: 'crash',
      title: 'Lesson crashes on open',
      description: 'Opening the second lesson closes the whole dashboard every time.',
      impact: 'high',
      pageUrl: '/individual/dashboard?tab=course',
      userAgent: 'test browser',
      reporterId: 'forged-id',
      reporterEmail: 'forged@example.test',
    },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(fields.reporterId, 'learner-id');
  assert.equal(fields.reporterEmail, 'learner@example.test');
  assert.equal(fields.category, 'crash');
  assert.equal(res.body.report.status, 'open');
});

test('administrator updates reject invalid states and record reviewer identity', async (t) => {
  const originalIsValidObjectId = require('mongoose').isValidObjectId;
  const originalFindById = PlatformFeedbackReport.findById;
  let report;
  require('mongoose').isValidObjectId = () => true;
  PlatformFeedbackReport.findById = async () => report;
  report = {
    status: 'open',
    adminNote: '',
    save: async function save() { this.saved = true; },
  };
  t.after(() => {
    require('mongoose').isValidObjectId = originalIsValidObjectId;
    PlatformFeedbackReport.findById = originalFindById;
  });

  const invalidRes = response();
  await controller.updateReport({ params: { reportId: 'report-id' }, body: { status: 'ignored' }, user: { _id: 'admin-id' } }, invalidRes);
  assert.equal(invalidRes.statusCode, 400);
  assert.equal(report.saved, undefined);

  const res = response();
  await controller.updateReport({
    params: { reportId: 'report-id' },
    body: { status: 'in_review', adminNote: 'Reproduced and assigned.' },
    user: { _id: 'admin-id' },
  }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(report.status, 'in_review');
  assert.equal(report.reviewedBy, 'admin-id');
  assert.equal(report.saved, true);
});

test('feedback inbox filters statuses and returns bounded pagination metadata', async (t) => {
  const originalFind = PlatformFeedbackReport.find;
  const originalCountDocuments = PlatformFeedbackReport.countDocuments;
  let filterUsed;
  let skipUsed;
  PlatformFeedbackReport.find = (filter) => {
    filterUsed = filter;
    return {
      sort() { return this; },
      skip(value) { skipUsed = value; return this; },
      limit() { return this; },
      lean: async () => [{ _id: 'report-id' }],
    };
  };
  PlatformFeedbackReport.countDocuments = async () => 26;
  t.after(() => {
    PlatformFeedbackReport.find = originalFind;
    PlatformFeedbackReport.countDocuments = originalCountDocuments;
  });

  const res = response();
  await controller.listReports({ query: { status: 'open', page: '2', limit: '10' } }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(filterUsed, { status: 'open' });
  assert.equal(skipUsed, 10);
  assert.equal(res.body.total, 26);
  assert.equal(res.body.pages, 3);
});
