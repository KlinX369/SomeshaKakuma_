const assert = require('node:assert/strict');
const test = require('node:test');

const Schema = require('../models/Schema');
const authController = require('../controllers/authController');

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('authenticated profile update saves the editable fields and returns sanitized user data', async (context) => {
  const originalFindById = Schema.findById;
  const user = {
    _id: 'individual-user-id',
    email: 'learner@example.org',
    name: 'Old Name',
    bio: '',
    phone: '',
    location: '',
    role: 'individual',
    isActive: true,
    save: async () => user,
  };
  Schema.findById = async () => user;
  context.after(() => { Schema.findById = originalFindById; });

  const res = response();
  await authController.updateProfile({
    user: { _id: user._id },
    body: {
      name: '  Learner Name ',
      bio: '  Curious learner  ',
      phone: '  +254700000000 ',
      location: ' Nairobi ',
      email: 'changed@example.org',
    },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(user.name, 'Learner Name');
  assert.equal(user.bio, 'Curious learner');
  assert.equal(user.phone, '+254700000000');
  assert.equal(user.location, 'Nairobi');
  assert.equal(user.email, 'learner@example.org');
  assert.equal(res.body.user.email, user.email);
});

test('profile update rejects blank names', async () => {
  const res = response();
  await authController.updateProfile({
    user: { _id: 'individual-user-id' },
    body: { name: '  ' },
  }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, 'Name cannot be empty.');
});

test('profile update rejects email-only changes', async () => {
  const res = response();
  await authController.updateProfile({
    user: { _id: 'individual-user-id' },
    body: { email: 'changed@example.org' },
  }, res);
  assert.equal(res.statusCode, 400);
});

test('dashboard tour completion is saved once and returned for the authenticated account', async (context) => {
  const originalFindById = Schema.findById;
  let saveCount = 0;
  const user = {
    _id: 'individual-user-id',
    isActive: true,
    dashboardTourCompletedAt: null,
    dashboardTourSeenAt: null,
    save: async () => { saveCount += 1; },
  };
  Schema.findById = async (id) => {
    assert.equal(id, user._id);
    return user;
  };
  context.after(() => { Schema.findById = originalFindById; });

  const firstResponse = response();
  await authController.completeDashboardTour({ user: { _id: user._id } }, firstResponse);
  const completedAt = user.dashboardTourCompletedAt;

  const secondResponse = response();
  await authController.completeDashboardTour({ user: { _id: user._id } }, secondResponse);

  assert.equal(firstResponse.statusCode, 200);
  assert.equal(secondResponse.statusCode, 200);
  assert.ok(completedAt instanceof Date);
  assert.equal(secondResponse.body.dashboardTourCompletedAt, completedAt);
  assert.equal(user.dashboardTourSeenAt, completedAt);
  assert.equal(saveCount, 1);
});

test('dashboard tour starts automatically for only the first request per account', async (context) => {
  const originalFindOneAndUpdate = Schema.findOneAndUpdate;
  const originalFindById = Schema.findById;
  let seenAt = null;
  let claimFilter;
  Schema.findOneAndUpdate = (filter, update) => {
    claimFilter = filter;
    return {
      select() { return this; },
      lean: async () => {
        if (seenAt) return null;
        seenAt = update.$set.dashboardTourSeenAt;
        return { _id: 'individual-user-id', dashboardTourSeenAt: seenAt };
      },
    };
  };
  Schema.findById = () => ({
    select() { return this; },
    lean: async () => ({
      _id: 'individual-user-id',
      isActive: true,
      dashboardTourSeenAt: seenAt,
      dashboardTourCompletedAt: null,
    }),
  });
  context.after(() => {
    Schema.findOneAndUpdate = originalFindOneAndUpdate;
    Schema.findById = originalFindById;
  });

  const firstResponse = response();
  await authController.startDashboardTour({ user: { _id: 'individual-user-id' } }, firstResponse);
  const secondResponse = response();
  await authController.startDashboardTour({ user: { _id: 'individual-user-id' } }, secondResponse);

  assert.deepEqual(claimFilter, {
    _id: 'individual-user-id',
    isActive: true,
    dashboardTourSeenAt: null,
    dashboardTourCompletedAt: null,
  });
  assert.equal(firstResponse.body.started, true);
  assert.equal(secondResponse.body.started, false);
  assert.ok(firstResponse.body.dashboardTourSeenAt instanceof Date);
});

test('dashboard tour completion rejects unavailable accounts', async (context) => {
  const originalFindById = Schema.findById;
  Schema.findById = async () => null;
  context.after(() => { Schema.findById = originalFindById; });

  const res = response();
  await authController.completeDashboardTour({ user: { _id: 'missing-user' } }, res);

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.message, 'Account not available.');
});

test('sanitized current user data includes dashboard tour completion status', () => {
  const completedAt = new Date('2025-01-02T03:04:05.000Z');
  const user = authController.sanitizeUser({
    _id: 'individual-user-id',
    role: 'individual',
    isActive: true,
    dashboardTourCompletedAt: completedAt,
    dashboardTourSeenAt: completedAt,
  });

  assert.equal(user.dashboardTourCompletedAt, completedAt);
  assert.equal(user.dashboardTourSeenAt, completedAt);
});
