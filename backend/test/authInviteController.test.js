const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const Schema = require('../models/Schema');
const controller = require('../controllers/authController');
const assertSafeMongooseFilter = require('../test-support/assertSafeMongooseFilter');

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test('administrator invitations activate only a valid unused token and set a password', async (t) => {
  const originalFindOne = Schema.findOne;
  const originalUpdateOne = Schema.updateOne;
  const rawToken = 'a'.repeat(64);
  let lookupFilter;
  let updateFilter;
  let updateDocument;
  Schema.findOne = (filter) => {
    lookupFilter = filter;
    return {
      select: async () => ({
        _id: 'staff-id',
        invitationExpiresAt: new Date(Date.now() + 60_000),
        sessionVersion: 2,
      }),
    };
  };
  Schema.updateOne = async (filter, update) => {
    updateFilter = filter;
    updateDocument = update;
    return { modifiedCount: 1 };
  };
  t.after(() => {
    Schema.findOne = originalFindOne;
    Schema.updateOne = originalUpdateOne;
  });

  const res = response();
  await controller.acceptInvite({
    body: { token: rawToken, newPassword: 'SecurePassword42!' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(
    updateFilter.invitationTokenHash,
    crypto.createHash('sha256').update(rawToken).digest('hex')
  );
  const safeLookupFilter = assertSafeMongooseFilter(lookupFilter);
  assert.deepEqual({
    ...safeLookupFilter,
    invitationExpiresAt: null,
  }, {
    invitationTokenHash: crypto.createHash('sha256').update(rawToken).digest('hex'),
    invitationExpiresAt: null,
    $or: [
      { role: { $in: ['org-admin', 'sch-admin'] }, isActive: false },
      { role: 'student', isActive: true },
    ],
  });
  assert.ok(safeLookupFilter.invitationExpiresAt.$gt instanceof Date);
  const safeUpdateFilter = assertSafeMongooseFilter(updateFilter);
  assert.deepEqual({
    ...safeUpdateFilter,
    invitationExpiresAt: null,
  }, {
    _id: 'staff-id',
    invitationTokenHash: crypto.createHash('sha256').update(rawToken).digest('hex'),
    invitationExpiresAt: null,
    $or: [
      { role: { $in: ['org-admin', 'sch-admin'] }, isActive: false },
      { role: 'student', isActive: true },
    ],
  });
  assert.equal(updateDocument.$set.isActive, true);
  assert.equal(updateDocument.$set.invitationTokenHash, null);
  assert.equal(updateDocument.$set.sessionVersion, 3);
  assert.match(updateDocument.$set.password, /^\$2[aby]\$/);
});

test('active student invitation sets a password once without changing role or activation', async (t) => {
  const originalFindOne = Schema.findOne;
  const originalUpdateOne = Schema.updateOne;
  const rawToken = 'c'.repeat(64);
  let lookupFilter;
  let updateFilter;
  let updateDocument;
  Schema.findOne = (filter) => {
    lookupFilter = filter;
    return {
      select: async () => ({
        _id: 'student-id',
        role: 'student',
        isActive: true,
        invitationExpiresAt: new Date(Date.now() + 60_000),
        sessionVersion: 4,
      }),
    };
  };
  Schema.updateOne = async (filter, update) => {
    updateFilter = filter;
    updateDocument = update;
    return { modifiedCount: 1 };
  };
  t.after(() => {
    Schema.findOne = originalFindOne;
    Schema.updateOne = originalUpdateOne;
  });

  const res = response();
  await controller.acceptInvite({
    body: { token: rawToken, newPassword: 'SecurePassword42!' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(lookupFilter.$or[1].role, 'student');
  assert.equal(lookupFilter.$or[1].isActive, true);
  assert.equal(updateFilter.$or[1].role, 'student');
  assert.equal(updateFilter.$or[1].isActive, true);
  assert.equal(updateDocument.$set.isActive, true);
  assert.equal(updateDocument.$set.invitationTokenHash, null);
  assert.equal(updateDocument.$set.sessionVersion, 5);
  assert.match(updateDocument.$set.password, /^\$2[aby]\$/);
});

test('administrator invitation rejects weak passwords without consuming the token', async (t) => {
  const originalFindOne = Schema.findOne;
  let lookupCalled = false;
  Schema.findOne = () => {
    lookupCalled = true;
    throw new Error('Weak passwords must be rejected before lookup.');
  };
  t.after(() => {
    Schema.findOne = originalFindOne;
  });

  const res = response();
  await controller.acceptInvite({
    body: { token: 'b'.repeat(64), newPassword: 'weak' },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(lookupCalled, false);
});

test('system-admin user list queries tenant administrators only', async (t) => {
  const originalFind = Schema.find;
  let query;
  const tenantAdmin = {
    _id: 'admin-id',
    name: 'School Admin',
    email: 'admin@example.org',
    role: 'sch-admin',
    isActive: true,
    isVerified: true,
    totalTimeSeconds: 120,
    schoolId: { _id: 'school-id', name: 'Test School', code: 'TEST' },
    createdAt: new Date('2026-01-01T00:00:00Z'),
  };
  Schema.find = (filter) => {
    query = filter;
    const result = {
      select() { return this; },
      populate() { return this; },
      sort() { return this; },
      lean: async () => [tenantAdmin],
    };
    return result;
  };
  t.after(() => { Schema.find = originalFind; });

  const res = response();
  await controller.getAdminUsers({}, res);

  assert.deepEqual(assertSafeMongooseFilter(query), {
    role: { $in: ['sch-admin', 'org-admin'] },
  });
  assert.equal(res.body.users.length, 1);
  assert.equal(res.body.users[0].tenantName, 'Test School');
  assert.equal(res.body.users[0].totalTimeSeconds, 120);
});

test('system-admin account actions cannot target student or staff accounts', async (t) => {
  const originalFindOne = Schema.findOne;
  let query;
  Schema.findOne = (filter) => {
    query = filter;
    return { select: async () => null };
  };
  t.after(() => { Schema.findOne = originalFindOne; });

  const res = response();
  await controller.updateUserStatus({
    params: { id: 'student-id' },
    body: { isActive: false },
  }, res);

  assert.deepEqual(assertSafeMongooseFilter(query), {
    _id: 'student-id',
    role: { $in: ['sch-admin', 'org-admin'] },
  });
  assert.equal(res.statusCode, 404);
});
