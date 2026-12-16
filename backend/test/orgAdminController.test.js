const assert = require('node:assert/strict');
const test = require('node:test');
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const Schema = require('../models/Schema');
const School = require('../models/School');
const sendEmail = require('../utils/sendEmail');
const controller = require('../controllers/orgAdminController');

test('organization school dashboards aggregate staff counts once instead of querying per school', async (t) => {
  const originalFind = School.find;
  const originalAggregate = Schema.aggregate;
  const originalSchemaFind = Schema.find;
  const schools = [
    {
      _id: 'school-1',
      name: 'North',
      code: 'N',
      address: 'A',
      settings: { timezone: 'Africa/Nairobi', termStartDate: '2026-01-05T00:00:00.000Z' },
    },
    { _id: 'school-2', name: 'South', code: 'S', address: 'B', settings: { timezone: 'Africa/Nairobi' } },
  ];
  const aggregateCalls = [];
  let schoolQuery;
  School.find = (query) => {
    schoolQuery = query;
    return {
      select() { return this; },
      lean: async () => schools,
    };
  };
  Schema.aggregate = async (pipeline) => {
    aggregateCalls.push(pipeline);
    return [
      { _id: 'school-1', students: 12, staff: 3 },
      { _id: 'school-2', students: 8, staff: 2 },
    ];
  };
  Schema.find = () => ({
    select() { return this; },
    sort() { return this; },
    lean: async () => [
      { _id: 'admin-1', schoolId: 'school-1', name: 'Admin One', email: 'admin1@example.test', isActive: true },
    ],
  });
  t.after(() => {
    School.find = originalFind;
    Schema.aggregate = originalAggregate;
    Schema.find = originalSchemaFind;
  });
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };

  await controller.getSchools({
    user: { _id: 'org-1', orgId: 'unrelated-org-id', role: 'org-admin' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(schoolQuery, { orgId: 'org-1' });
  assert.deepEqual(res.body.map((school) => ({
    id: school.id,
    name: school.name,
    code: school.code,
    address: school.address,
    students: school.students,
    staff: school.staff,
    adminEmail: school.admin?.email || null,
    termStartDate: school.settings.termStartDate,
  })), [
    { id: 'school-1', name: 'North', code: 'N', address: 'A', students: 12, staff: 3, adminEmail: 'admin1@example.test', termStartDate: '2026-01-05' },
    { id: 'school-2', name: 'South', code: 'S', address: 'B', students: 8, staff: 2, adminEmail: null, termStartDate: '' },
  ]);
  assert.equal(aggregateCalls.length, 1);
  assert.deepEqual(aggregateCalls[0][0], { $match: { schoolId: { $in: ['school-1', 'school-2'] } } });
});

test('organization stats do not expose database errors to callers', async (t) => {
  const originalFind = School.find;
  School.find = () => {
    throw new Error('Sensitive database diagnostic');
  };
  t.after(() => { School.find = originalFind; });
  const originalConsoleError = console.error;
  console.error = () => {};
  t.after(() => { console.error = originalConsoleError; });
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };

  await controller.getNetworkStats({ user: { _id: 'org-1' } }, res);

  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { message: 'Failed to fetch network statistics.' });
});

test('organization administrators can update their own school and administrator details', async (t) => {
  const originals = {
    findOneSchool: School.findOne,
    findOneUser: Schema.findOne,
    startSession: mongoose.startSession,
  };
  const school = {
    _id: 'school-1',
    name: 'Old name',
    code: 'OLD-1',
    address: '',
    phone: '',
    logo: '',
    emailDomain: '',
    settings: { timezone: 'Africa/Nairobi' },
    async save() {},
  };
  const admin = {
    _id: 'admin-1',
    name: 'Old admin',
    email: 'old@example.test',
    sessionVersion: 1,
    async save() {},
  };
  School.findOne = async () => school;
  let userLookupCount = 0;
  Schema.findOne = () => {
    userLookupCount += 1;
    return {
      select() { return this; },
      sort() { return Promise.resolve(userLookupCount === 1 ? admin : null); },
      lean: async () => null,
    };
  };
  mongoose.startSession = async () => ({
    async withTransaction(callback) { await callback(); },
    async endSession() {},
  });
  t.after(() => {
    School.findOne = originals.findOneSchool;
    Schema.findOne = originals.findOneUser;
    mongoose.startSession = originals.startSession;
  });

  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await controller.updateSchool({
    user: { _id: 'org-1', orgId: 'org-1' },
    params: { schoolId: '64b000000000000000000001' },
    body: {
      name: 'New name',
      phone: '+254700000000',
      emailDomain: 'learn.example',
      adminName: 'New admin',
      adminEmail: 'new@example.test',
      settings: { academicYear: '2026-2027', currentTerm: 'term1', timezone: 'Africa/Nairobi' },
    },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(school.name, 'New name');
  assert.equal(school.emailDomain, 'learn.example');
  assert.equal(school.settings.academicYear, '2026-2027');
  assert.equal(admin.name, 'New admin');
  assert.equal(admin.email, 'new@example.test');
  assert.equal(admin.sessionVersion, 2);
  assert.equal(res.body.school.admin.email, 'new@example.test');
});

test('organization administrators cannot change a school code without confirmation', async (t) => {
  const originalStartSession = mongoose.startSession;
  mongoose.startSession = async () => ({
    async withTransaction() {},
    async endSession() {},
  });
  const originalFindOne = School.findOne;
  School.findOne = async () => ({
    _id: 'school-1',
    code: 'OLD-1',
    settings: { timezone: 'Africa/Nairobi' },
  });
  t.after(() => {
    mongoose.startSession = originalStartSession;
    School.findOne = originalFindOne;
  });

  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await controller.updateSchool({
    user: { _id: 'org-1', orgId: 'org-1' },
    params: { schoolId: '64b000000000000000000001' },
    body: { code: 'NEW-1' },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Confirm the school code change/);
});

test('credential resend rotates the password and returns delivery failure without exposing logs', async (t) => {
  const originals = {
    findOneSchool: School.findOne,
    findOneUser: Schema.findOne,
    sendSecurityEmail: sendEmail.sendSecurityEmail,
    nodeEnv: process.env.NODE_ENV,
  };
  const school = { _id: 'school-1', name: 'North' };
  const admin = {
    _id: 'admin-1',
    name: 'Admin',
    email: 'admin@example.test',
    isActive: true,
    sessionVersion: 3,
    async save() {},
  };
  School.findOne = () => ({
    select() { return Promise.resolve(school); },
  });
  Schema.findOne = () => ({
    select() { return this; },
    sort() { return Promise.resolve(admin); },
  });
  process.env.NODE_ENV = 'development';
  sendEmail.sendSecurityEmail = async () => { throw new Error('Email provider unavailable'); };
  t.after(() => {
    School.findOne = originals.findOneSchool;
    Schema.findOne = originals.findOneUser;
    sendEmail.sendSecurityEmail = originals.sendSecurityEmail;
    process.env.NODE_ENV = originals.nodeEnv;
  });

  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await controller.resendSchoolAdminCredentials({
    user: { _id: 'org-1', orgId: 'org-1' },
    params: { schoolId: '64b000000000000000000001' },
  }, res);

  assert.equal(res.statusCode, 502);
  assert.equal(res.body.delivery.status, 'failed');
  assert.equal(admin.sessionVersion, 4);
  assert.equal(await bcrypt.compare(res.body.credentials.password, admin.password), true);
  assert.equal(res.body.credentials.loginEmail, admin.email);
});
