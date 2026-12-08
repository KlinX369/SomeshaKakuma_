const assert = require('node:assert/strict');
const test = require('node:test');
const Schema = require('../models/Schema');
const School = require('../models/School');
const controller = require('../controllers/orgAdminController');

test('organization school dashboards aggregate staff counts once instead of querying per school', async (t) => {
  const originalFind = School.find;
  const originalAggregate = Schema.aggregate;
  const schools = [
    { _id: 'school-1', name: 'North', code: 'N', address: 'A' },
    { _id: 'school-2', name: 'South', code: 'S', address: 'B' },
  ];
  const aggregateCalls = [];
  School.find = () => ({
    select() { return this; },
    lean: async () => schools,
  });
  Schema.aggregate = async (pipeline) => {
    aggregateCalls.push(pipeline);
    return [
      { _id: 'school-1', students: 12, staff: 3 },
      { _id: 'school-2', students: 8, staff: 2 },
    ];
  };
  t.after(() => {
    School.find = originalFind;
    Schema.aggregate = originalAggregate;
  });
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };

  await controller.getSchools({ user: { orgId: 'org-1' } }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, [
    { id: 'school-1', name: 'North', code: 'N', address: 'A', students: 12, staff: 3 },
    { id: 'school-2', name: 'South', code: 'S', address: 'B', students: 8, staff: 2 },
  ]);
  assert.equal(aggregateCalls.length, 1);
  assert.deepEqual(aggregateCalls[0][0], { $match: { schoolId: { $in: ['school-1', 'school-2'] } } });
});
