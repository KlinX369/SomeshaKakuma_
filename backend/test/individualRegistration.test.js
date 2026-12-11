const assert = require('node:assert/strict');
const test = require('node:test');

process.env.NODE_ENV = 'test';

const Schema = require('../models/Schema');
const authController = require('../controllers/authController');

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('public registration creates a school-independent individual account with email verification pending', async (t) => {
  const originalFindOne = Schema.findOne;
  const originalSave = Schema.prototype.save;
  let savedUser;
  Schema.findOne = () => ({
    select() { return this; },
    lean: async () => null,
  });
  Schema.prototype.save = async function save() {
    savedUser = this;
    return this;
  };
  t.after(() => {
    Schema.findOne = originalFindOne;
    Schema.prototype.save = originalSave;
  });

  const res = response();
  await authController.registerStaff({
    body: {
      name: 'Independent Learner',
      email: 'learner@example.org',
      password: 'StrongPassword42!',
    },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(savedUser.role, 'individual');
  assert.equal(savedUser.schoolId, null);
  assert.equal(savedUser.isVerified, false);
  assert.equal(savedUser.otpPurpose, 'authentication');
  assert.equal(res.body.requiresOTP, true);
});
