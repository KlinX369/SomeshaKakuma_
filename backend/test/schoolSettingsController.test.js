const assert = require('node:assert/strict');
const test = require('node:test');
const controller = require('../controllers/schoolSettingsController');
const School = require('../models/School');

function responseCapture() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('school settings reject system administrators without looking up a school', async () => {
  const res = responseCapture();
  await controller.getSchoolSettings({ user: { role: 'system-admin', schoolId: '64b000000000000000000001' } }, res);

  assert.equal(res.statusCode, 403);
  assert.match(res.body.message, /School administrator access/);
});

test('school settings reject unsupported fields instead of silently ignoring them', async () => {
  const res = responseCapture();
  await controller.updateSchoolSettings({
    user: { role: 'sch-admin', schoolId: '64b000000000000000000001' },
    body: { code: 'ATTACKER-CONTROLLED' },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Unsupported school setting/);
});

test('school settings reject invalid domains, dates, and non-HTTPS logos before saving', async (t) => {
  const schoolAdmin = { role: 'sch-admin', schoolId: '64b000000000000000000001' };
  const invalidUpdates = [
    { emailDomain: 'not a domain' },
    { logo: 'javascript:alert(1)' },
    { logo: 'http://example.test/logo.png' },
    { settings: { termStartDate: '2026-02-31' } },
    { settings: { timezone: 'Not/A_Timezone' } },
  ];

  for (const body of invalidUpdates) {
    await t.test(JSON.stringify(body), async () => {
      const res = responseCapture();
      await controller.updateSchoolSettings({ user: schoolAdmin, body }, res);
      assert.equal(res.statusCode, 400);
      assert.ok(res.body.message);
    });
  }
});

test('school settings allow this school’s uploaded logo on a local development backend', async (t) => {
  const originalFindById = School.findById;
  const school = {
    name: 'Old name',
    code: 'SCHOOL-01',
    address: '',
    phone: '',
    logo: '',
    emailDomain: '',
    settings: { timezone: 'Africa/Nairobi' },
    saved: false,
    async save() { this.saved = true; },
  };
  School.findById = async () => school;
  t.after(() => { School.findById = originalFindById; });

  const res = responseCapture();
  await controller.updateSchoolSettings({
    user: { role: 'sch-admin', schoolId: '64b000000000000000000001' },
    protocol: 'http',
    get: () => 'localhost:5000',
    body: { logo: 'http://localhost:5000/uploads/school-logos/64b000000000000000000001/123-logo.webp' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(school.saved, true);
  assert.match(res.body.school.logo, /^http:\/\/localhost:5000\/uploads\/school-logos\//);
});

test('school settings persist validated profile and term preferences', async (t) => {
  const originalFindById = School.findById;
  const school = {
    name: 'Old name',
    code: 'SCHOOL-01',
    address: '',
    phone: '',
    logo: '',
    emailDomain: '',
    settings: { timezone: 'Africa/Nairobi', currentTerm: '', academicYear: '', termStartDate: null, termEndDate: null },
    saved: false,
    async save() { this.saved = true; },
  };
  School.findById = async () => school;
  t.after(() => { School.findById = originalFindById; });

  const res = responseCapture();
  await controller.updateSchoolSettings({
    user: { role: 'sch-admin', schoolId: '64b000000000000000000001' },
    body: {
      name: 'Somesha School',
      emailDomain: 'learn.example',
      settings: {
        academicYear: '2026-2027',
        currentTerm: 'term1',
        termStartDate: '2026-01-05',
        termEndDate: '2026-04-03',
        timezone: 'Africa/Nairobi',
      },
    },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(school.saved, true);
  assert.equal(res.body.school.name, 'Somesha School');
  assert.equal(res.body.school.code, 'SCHOOL-01');
  assert.equal(res.body.school.settings.academicYear, '2026-2027');
  assert.equal(res.body.school.settings.termStartDate, '2026-01-05');
});
