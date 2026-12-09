const assert = require('node:assert/strict');
const test = require('node:test');

const originalNodeEnv = process.env.NODE_ENV;
process.env.NODE_ENV = 'production';

const emailService = require('../utils/sendEmail');
const originalSendOTPEmail = emailService.sendOTPEmail;
const originalSendSecurityEmail = emailService.sendSecurityEmail;
let deliveredOtp;
let failOtpDelivery = false;
emailService.sendOTPEmail = async (_email, otp, purpose) => {
  if (failOtpDelivery) throw new Error('test mail transport failure');
  deliveredOtp = { otp, purpose };
};
emailService.sendSecurityEmail = async () => {};

const Schema = require('../models/Schema');
const authController = require('../controllers/authController');

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('Google-only accounts can receive a reset OTP and set a password', async (t) => {
  const originalFindOne = Schema.findOne;
  const originalUpdateOne = Schema.updateOne;
  const user = {
    _id: 'google-account-id',
    email: 'google-learner@example.org',
    name: 'Google Learner',
    role: 'individual',
    password: null,
    authMethods: ['google'],
    isActive: true,
    isVerified: true,
    otpLastSentAt: null,
    sessionVersion: 0,
    save: async () => user,
  };
  const updates = [];

  Schema.findOne = () => ({ select: async () => user });
  Schema.updateOne = async (...args) => {
    updates.push(args);
    return { matchedCount: 1, modifiedCount: 1 };
  };
  t.after(() => {
    Schema.findOne = originalFindOne;
    Schema.updateOne = originalUpdateOne;
    emailService.sendOTPEmail = originalSendOTPEmail;
    emailService.sendSecurityEmail = originalSendSecurityEmail;
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
  });

  const requestResult = response();
  await authController.forgotPassword({
    body: { email: user.email },
  }, requestResult);

  assert.equal(requestResult.statusCode, 200);
  assert.equal(deliveredOtp.purpose, 'password-reset');
  assert.match(deliveredOtp.otp, /^\d{6}$/);
  assert.equal(user.otpPurpose, 'password-reset');

  const verifyResult = response();
  await authController.verifyResetOTP({
    body: { email: user.email, otp: deliveredOtp.otp },
  }, verifyResult);

  assert.equal(verifyResult.statusCode, 200);
  assert.equal(verifyResult.body.resetReady, true);

  const resetResult = response();
  await authController.resetPassword({
    body: {
      email: user.email,
      resetToken: verifyResult.body.resetToken,
      newPassword: 'NewStrongPassword42!',
    },
  }, resetResult);

  assert.equal(resetResult.statusCode, 200);
  assert.equal(updates[1][1].$addToSet.authMethods, 'password');
  assert.ok(updates[1][1].$set.password);
});

test('a failed reset email clears its unusable OTP and resend cooldown', async (t) => {
  const originalFindOne = Schema.findOne;
  const originalUpdateOne = Schema.updateOne;
  const user = {
    _id: 'google-account-id',
    email: 'google-learner@example.org',
    isActive: true,
    otpLastSentAt: null,
    save: async () => user,
  };
  failOtpDelivery = true;
  Schema.findOne = () => ({ select: async () => user });
  Schema.updateOne = async () => ({ matchedCount: 1 });
  t.after(() => {
    Schema.findOne = originalFindOne;
    Schema.updateOne = originalUpdateOne;
    failOtpDelivery = false;
  });

  const res = response();
  await authController.forgotPassword({
    body: { email: user.email },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.message, 'If that email exists, a reset code has been sent.');
  assert.equal(user.otpHash, null);
  assert.equal(user.otpExpiry, null);
  assert.equal(user.otpPurpose, null);
  assert.equal(user.otpLastSentAt, null);
});
