const assert = require('node:assert/strict');
const test = require('node:test');

const originalNodeEnv = process.env.NODE_ENV;
process.env.NODE_ENV = 'test';

const Schema = require('../models/Schema');
const emailOutbox = require('../services/emailOutboxService');
const originalEnqueueEmail = emailOutbox.enqueueEmail;
let queuedEmail;
emailOutbox.enqueueEmail = async (item) => {
  queuedEmail = item;
};
const authController = require('../controllers/authController');

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('registration returns promptly when OTP email delivery is queued', async (t) => {
  const originalFindOne = Schema.findOne;
  const originalSave = Schema.prototype.save;
  let savedUser;
  let saveCount = 0;
  Schema.findOne = () => ({
    select() { return this; },
    lean: async () => null,
  });
  Schema.prototype.save = async function save() {
    savedUser = this;
    saveCount += 1;
    return this;
  };

  t.after(() => {
    Schema.findOne = originalFindOne;
    Schema.prototype.save = originalSave;
    emailOutbox.enqueueEmail = originalEnqueueEmail;
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
  });

  const res = response();
  await authController.registerStaff({
    body: {
      email: 'learner@example.org',
      password: 'StrongPassword42!',
    },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.requiresOTP, true);
  assert.equal(savedUser.role, 'individual');
  assert.equal(savedUser.otpPurpose, 'authentication');
  assert.equal(saveCount, 1);
  assert.equal(queuedEmail.recipient, 'learner@example.org');
  assert.equal(queuedEmail.template, 'authentication');
  assert.match(queuedEmail.payload.otp, /^\d{6}$/);
});
