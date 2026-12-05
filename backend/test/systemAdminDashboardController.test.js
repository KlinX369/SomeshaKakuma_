const assert = require('node:assert/strict');
const test = require('node:test');
const Schema = require('../models/Schema');
const School = require('../models/School');
const controller = require('../controllers/systemAdminDashboardController');

test('system-admin network stats are global and do not require a school assignment', async (t) => {
  const originalSchemaCount = Schema.countDocuments;
  const originalSchoolCount = School.countDocuments;
  Schema.countDocuments = async (filter) => {
    if (filter.role === 'org-admin') return 3;
    if (filter.role === 'student') return 42;
    throw new Error('Unexpected account filter');
  };
  School.countDocuments = async (filter) => {
    if (!filter) return 7;
    if (filter.orgId === null) return 2;
    if (filter.orgId?.$ne === null) return 5;
    throw new Error('Unexpected school filter');
  };
  t.after(() => {
    Schema.countDocuments = originalSchemaCount;
    School.countDocuments = originalSchoolCount;
  });
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };

  await controller.getDashboardStats({}, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, {
    totalOrganizations: 3,
    totalSchools: 7,
    independentSchools: 2,
    networkedSchools: 5,
    totalStudents: 42,
  });
});

test('organization creation rejects incomplete administrator details before writing', async () => {
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };

  await controller.createOrganization({ body: { orgName: 'Network' } }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /administrator name/);
});

test('school creation rejects an invalid organization ID before writing', async () => {
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };

  await controller.createSchool({
    body: {
      schoolName: 'Example School',
      schoolCode: 'EXAMPLE-01',
      adminName: 'School Admin',
      adminEmail: 'admin@example.test',
      orgId: 'not-an-object-id',
    },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Organization ID is invalid/);
});
