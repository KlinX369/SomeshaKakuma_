const assert = require('node:assert/strict');
const test = require('node:test');
const Schema = require('../models/Schema');
const controller = require('../controllers/schAdminController');

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test('school admins invite scoped helper admins using a hashed one-time token', async (t) => {
  const originals = {
    nodeEnv: process.env.NODE_ENV,
    exists: Schema.exists,
    create: Schema.create,
  };
  process.env.NODE_ENV = 'test';
  Schema.exists = async () => null;
  let created;
  Schema.create = async (value) => {
    created = { _id: 'new-admin-id', ...value };
    return created;
  };
  t.after(() => {
    if (originals.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originals.nodeEnv;
    Schema.exists = originals.exists;
    Schema.create = originals.create;
  });

  const res = response();
  await controller.inviteSchoolAdmin({
    user: { _id: 'inviter-id', name: 'Current Admin', role: 'sch-admin', schoolId: 'school-id' },
    body: { name: 'Assistant Admin', email: 'Assistant@school.example' },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(created.email, 'assistant@school.example');
  assert.equal(created.role, 'sch-admin');
  assert.equal(created.schoolId, 'school-id');
  assert.equal(created.isActive, false);
  assert.match(created.invitationTokenHash, /^[a-f0-9]{64}$/);
  assert.equal(res.body.admin.email, 'assistant@school.example');
  assert.equal(Object.prototype.hasOwnProperty.call(res.body, 'token'), false);
});

test('non-school administrators cannot invite school administrators', async (t) => {
  const originalExists = Schema.exists;
  let lookedUp = false;
  Schema.exists = async () => { lookedUp = true; return null; };
  t.after(() => { Schema.exists = originalExists; });

  const res = response();
  await controller.inviteSchoolAdmin({
    user: { role: 'system-admin', schoolId: 'school-id' },
    body: { name: 'Assistant Admin', email: 'assistant@school.example' },
  }, res);

  assert.equal(res.statusCode, 403);
  assert.equal(lookedUp, false);
});
