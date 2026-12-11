const assert = require('node:assert/strict');
const test = require('node:test');

const originalNodeEnv = process.env.NODE_ENV;
process.env.NODE_ENV = 'test';

const Schema = require('../models/Schema');
const bcrypt = require('bcrypt');
const emailOutbox = require('../services/emailOutboxService');
const originalFindOne = Schema.findOne;
const originalUpdateOne = Schema.updateOne;
const originalSave = Schema.prototype.save;
const originalEnqueueEmail = emailOutbox.enqueueEmail;
const originalBcryptHash = bcrypt.hash;
const originalBcryptCompare = bcrypt.compare;
let queued = [];
let queueFailure;
emailOutbox.enqueueEmail = async (item) => {
  if (queueFailure) throw queueFailure;
  queued.push(item);
};
const authController = require('../controllers/authController');

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function createUser() {
  return {
    _id: 'otp-user-id',
    email: 'learner@example.org',
    password: 'stored-hash',
    role: 'individual',
    isActive: true,
    isVerified: false,
    otpLastSentAt: null,
    failedLoginAttempts: 0,
    sessionVersion: 0,
    save: async () => {},
  };
}

test('login, resend, and forgot-password queue OTPs without calling the email provider', async (t) => {
  queued = [];
  queueFailure = null;
  let user = createUser();
  Schema.findOne = () => ({ select: async () => user });
  Schema.updateOne = async () => ({ matchedCount: 1 });
  bcrypt.hash = async () => 'dummy-hash';
  bcrypt.compare = async () => true;

  t.after(() => {
    Schema.findOne = originalFindOne;
    Schema.updateOne = originalUpdateOne;
    Schema.prototype.save = originalSave;
    emailOutbox.enqueueEmail = originalEnqueueEmail;
    bcrypt.hash = originalBcryptHash;
    bcrypt.compare = originalBcryptCompare;
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
  });

  const loginResponse = response();
  await authController.loginStaff({
    body: { email: user.email, password: 'CorrectPassword42!' },
    ip: '127.0.0.1',
    cookies: {},
    get: () => '',
  }, loginResponse);
  assert.equal(loginResponse.statusCode, 200);
  assert.equal(queued[0].template, 'authentication');

  user = createUser();
  const resendResponse = response();
  await authController.resendOTP({ body: { email: user.email } }, resendResponse);
  assert.equal(resendResponse.statusCode, 200);
  assert.equal(queued[1].template, 'authentication');

  user = createUser();
  const forgotResponse = response();
  await authController.forgotPassword({ body: { email: user.email } }, forgotResponse);
  assert.equal(forgotResponse.statusCode, 200);
  assert.equal(queued[2].template, 'password-reset');
  assert.ok(queued.every((item) => /^\d{6}$/.test(item.payload.otp)));
  assert.ok(queued.every((item) => item.expiresAt instanceof Date && item.expiresAt > new Date()));
});
