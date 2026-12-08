const assert = require('node:assert/strict');
const test = require('node:test');
const PlatformLicense = require('../models/PlatformLicense');
const School = require('../models/School');
const { hasTenantAccess } = require('../middleware/authMiddleware');

test('tenant access checks are exported and allow system admins without database lookups', async () => {
  assert.equal(typeof hasTenantAccess, 'function');
  assert.equal(await hasTenantAccess({ role: 'system-admin' }), true);
});

test('school users inherit the organization license and frozen tenants are denied', async (t) => {
  const originalFindById = School.findById;
  const originalFindOne = PlatformLicense.findOne;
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
  PlatformLicense.findOne = () => ({
    select() { return this; },
    lean: async () => null,
  });
  t.after(() => { PlatformLicense.findOne = originalFindOne; });

  assert.equal(await hasTenantAccess({ role: 'org-admin', _id: 'organization-id' }), true);
});
