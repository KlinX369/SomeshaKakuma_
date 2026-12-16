const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const Schema = require('../models/Schema');
const PlatformLicense = require('../models/PlatformLicense');
const School = require('../models/School');
const { hasTenantAccess, invalidateTenantAccessCache, protect } = require('../middleware/authMiddleware');

test('tenant access checks are exported and allow system admins without database lookups', async () => {
  assert.equal(typeof hasTenantAccess, 'function');
  assert.equal(await hasTenantAccess({ role: 'system-admin' }), true);
});

test('school users inherit the organization license and frozen tenants are denied', async (t) => {
  const originalFindById = School.findById;
  const originalFindOne = PlatformLicense.findOne;
  invalidateTenantAccessCache();
  let licenseQuery;
  School.findById = () => ({
    select() { return this; },
    lean: async () => ({ _id: 'school-id', orgId: 'organization-id' }),
  });
  PlatformLicense.findOne = (filter) => {
    licenseQuery = filter;
    return {
      select() { return this; },
      lean: async () => ({ status: 'frozen' }),
    };
  };
  t.after(() => {
    School.findById = originalFindById;
    PlatformLicense.findOne = originalFindOne;
  });

  const allowed = await hasTenantAccess({ role: 'sch-admin', schoolId: 'school-id' });

  assert.deepEqual(licenseQuery, {
    tenantType: 'organization',
    tenantId: 'organization-id',
  });
  assert.equal(allowed, false);
});

test('legacy tenants without license records remain accessible', async (t) => {
  const originalFindOne = PlatformLicense.findOne;
  invalidateTenantAccessCache();
  PlatformLicense.findOne = () => ({
    select() { return this; },
    lean: async () => null,
  });
  t.after(() => { PlatformLicense.findOne = originalFindOne; });

  assert.equal(await hasTenantAccess({ role: 'org-admin', _id: 'organization-id' }), true);
});

test('database outages during authentication return 503 instead of invalid-token 401', async (t) => {
  const originalFindById = Schema.findById;
  const originalJwtSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-auth-middleware-secret';
  Schema.findById = () => {
    throw new Error('database connection unavailable');
  };
  t.after(() => {
    Schema.findById = originalFindById;
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  });

  const req = {
    header: () => `Bearer ${jwt.sign({ id: 'user-id' }, process.env.JWT_SECRET)}`,
    headers: {},
  };
  const res = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };

  await protect(req, res, () => assert.fail('next should not be called'));

  assert.equal(res.statusCode, 503);
  assert.match(res.body.message, /temporarily unavailable/i);
});

test('authentication includes dashboard tour status for current-user responses', async (t) => {
  const originalFindById = Schema.findById;
  const originalJwtSecret = process.env.JWT_SECRET;
  const seenAt = new Date('2026-01-02T03:04:05.000Z');
  let selectedFields = '';
  process.env.JWT_SECRET = 'test-auth-middleware-secret';
  Schema.findById = () => ({
    select(fields) {
      selectedFields = fields;
      return this;
    },
    lean: async () => ({
      _id: 'user-id',
      role: 'individual',
      isActive: true,
      isVerified: true,
      dashboardTourSeenAt: seenAt,
      dashboardTourCompletedAt: null,
    }),
  });
  t.after(() => {
    Schema.findById = originalFindById;
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  });

  const req = {
    header: () => `Bearer ${jwt.sign({ id: 'user-id' }, process.env.JWT_SECRET)}`,
    headers: {},
  };
  const res = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  let nextCalled = false;

  await protect(req, res, () => { nextCalled = true; });

  assert.equal(nextCalled, true);
  assert.match(selectedFields, /\bdashboardTourSeenAt\b/);
  assert.equal(req.user.dashboardTourSeenAt, seenAt);
});
