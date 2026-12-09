const assert = require('node:assert/strict');
const test = require('node:test');

const originalNodeEnv = process.env.NODE_ENV;
process.env.NODE_ENV = 'production';

const emailService = require('../utils/sendEmail');
const originalSendOTPEmail = emailService.sendOTPEmail;
emailService.sendOTPEmail = async () => {
  throw new Error('test mail transport failure');
};

const Schema = require('../models/Schema');
const authController = require('../controllers/authController');

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('registration reports OTP delivery failure and clears undelivered code state', async (t) => {
  const originalFindOne = Schema.findOne;
  const originalSave = Schema.prototype.save;
  let savedUser;
  let saveCount = 0;
  Schema.findOne = async () => null;
  Schema.prototype.save = async function save() {
    savedUser = this;
    saveCount += 1;
    return this;
  };

  t.after(() => {
    Schema.findOne = originalFindOne;
    Schema.prototype.save = originalSave;
    emailService.sendOTPEmail = originalSendOTPEmail;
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

  assert.equal(res.statusCode, 503);
  assert.equal(res.body.requiresOTP, true);
  assert.equal(res.body.emailDeliveryFailed, true);
  assert.equal(savedUser.role, 'individual');
  assert.equal(savedUser.otpHash, null);
  assert.equal(savedUser.otpExpiry, null);
  assert.equal(savedUser.otpPurpose, null);
  assert.equal(savedUser.otpLastSentAt, null);
  assert.equal(saveCount, 2);
});
