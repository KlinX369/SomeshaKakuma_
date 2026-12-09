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
