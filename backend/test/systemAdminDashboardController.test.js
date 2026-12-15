const assert = require('node:assert/strict');
const test = require('node:test');
const Schema = require('../models/Schema');
const School = require('../models/School');
const controller = require('../controllers/systemAdminDashboardController');

test('system-admin network stats are global and do not require a school assignment', async (t) => {
  const originalSchemaCount = Schema.countDocuments;
  const originalSchoolFind = School.find;
  Schema.countDocuments = async (filter) => {
    if (filter.role === 'org-admin') return 3;
    if (filter.role === 'student') return 42;
    throw new Error('Unexpected account filter');
  };
  School.find = () => ({
    select() { return this; },
    lean: async () => [
      { orgId: null },
      { orgId: null },
      { orgId: 'org-1' },
      { orgId: 'org-1' },
      { orgId: 'org-1' },
      { orgId: 'org-1' },
      { orgId: 'org-1' },
    ],
  });
  t.after(() => {
    Schema.countDocuments = originalSchemaCount;
    School.find = originalSchoolFind;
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

test('system-admin organization list includes school and account totals', async (t) => {
  const originals = {
    find: Schema.find,
    aggregate: Schema.aggregate,
    schoolFind: School.find,
  };
  const orgId = '64b000000000000000000099';
  const schoolId = '64b000000000000000000001';
  Schema.find = (filter) => ({
    select() { return this; },
    sort() { return this; },
    lean: async () => (filter.role === 'org-admin'
      ? [{
        _id: orgId,
        name: 'Organization Admin',
        email: 'admin@example.test',
        orgName: 'North Network',
        orgAddress: 'Nairobi',
      }]
      : []),
  });
  Schema.aggregate = async () => [{ _id: schoolId, studentCount: 14, staffCount: 3 }];
  School.find = () => ({
    select() { return this; },
    sort() { return this; },
    lean: async () => [{ _id: schoolId, orgId, name: 'North School', code: 'NORTH' }],
  });
  t.after(() => {
    Schema.find = originals.find;
    Schema.aggregate = originals.aggregate;
    School.find = originals.schoolFind;
  });
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };

  await controller.getOrganizations({}, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body[0], {
    id: orgId,
    name: 'North Network',
    adminName: 'Organization Admin',
    adminEmail: 'admin@example.test',
    address: 'Nairobi',
    logo: '',
    schoolCount: 1,
    studentCount: 14,
    staffCount: 3,
    schools: [{ id: schoolId, name: 'North School', code: 'NORTH' }],
  });
});

test('system-admin school list resolves organization references without populate', async (t) => {
  const originals = {
    find: Schema.find,
    aggregate: Schema.aggregate,
    schoolFind: School.find,
  };
  const orgId = '64b000000000000000000099';
  const schoolId = '64b000000000000000000001';
  const schools = [
    { _id: schoolId, name: 'North School', code: 'NORTH', orgId },
    { _id: '64b000000000000000000002', name: 'Independent School', code: 'IND', orgId: null },
  ];
  Schema.find = (filter) => ({
    select() { return this; },
    sort() { return this; },
    lean: async () => {
      if (filter.role === 'sch-admin') {
        return [{ name: 'School Admin', email: 'school@example.test', schoolId }];
      }
      if (filter.role === 'org-admin') {
        return [{ _id: orgId, name: 'Organization Admin', orgName: 'North Network' }];
      }
      return [];
    },
  });
  Schema.aggregate = async () => [
    { _id: schoolId, studentCount: 14, staffCount: 3 },
  ];
  School.find = () => ({
    select() { return this; },
    sort() { return this; },
    lean: async () => schools,
  });
  t.after(() => {
    Schema.find = originals.find;
    Schema.aggregate = originals.aggregate;
    School.find = originals.schoolFind;
  });
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };

  await controller.getSchools({}, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, [
    {
      id: schoolId,
      name: 'North School',
      code: 'NORTH',
      address: '',
      isIndependent: false,
      organization: { id: orgId, name: 'North Network' },
      schAdmin: { name: 'School Admin', email: 'school@example.test' },
      studentCount: 14,
      staffCount: 3,
    },
    {
      id: '64b000000000000000000002',
      name: 'Independent School',
      code: 'IND',
      address: '',
      isIndependent: true,
      organization: null,
      schAdmin: null,
      studentCount: 0,
      staffCount: 0,
    },
  ]);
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
