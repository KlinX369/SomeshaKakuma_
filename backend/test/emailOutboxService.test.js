const assert = require('node:assert/strict');
const test = require('node:test');

const originalEnv = {
  NODE_ENV: process.env.NODE_ENV,
  JWT_SECRET: process.env.JWT_SECRET,
};
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-outbox-encryption-key';

const emailModule = require('../utils/sendEmail');
const originalSendOTPEmail = emailModule.sendOTPEmail;
let deliveredOtp;
emailModule.sendOTPEmail = async (_recipient, otp, purpose) => {
  deliveredOtp = { otp, purpose };
};

const EmailOutbox = require('../models/EmailOutbox');
const outbox = require('../services/emailOutboxService');

test('OTP outbox payloads are encrypted and cleared after delivery', async (t) => {
  const originalCreate = EmailOutbox.create;
  const originalUpdateMany = EmailOutbox.updateMany;
  const originalFind = EmailOutbox.find;
  const originalFindOneAndUpdate = EmailOutbox.findOneAndUpdate;
  const originalUpdateOne = EmailOutbox.updateOne;
  let queuedItem;
  const updates = [];
  const item = {
    _id: 'queued-otp-id',
    recipient: 'learner@example.org',
    template: 'password-reset',
    attempts: 0,
    payload: {},
  };

  EmailOutbox.create = async (data) => {
    queuedItem = data;
    return data;
  };
  EmailOutbox.updateMany = async () => ({ modifiedCount: 0 });
  EmailOutbox.find = () => ({
    sort() { return this; },
    limit() { return this; },
    lean: async () => [{ ...item, payload: queuedItem.payload }],
  });
  EmailOutbox.findOneAndUpdate = async () => ({
    ...item,
    attempts: 1,
    status: 'sending',
    payload: queuedItem.payload,
  });
  EmailOutbox.updateOne = async (...args) => {
    updates.push(args);
    return { modifiedCount: 1 };
  };
  t.after(() => {
    EmailOutbox.create = originalCreate;
    EmailOutbox.updateMany = originalUpdateMany;
    EmailOutbox.find = originalFind;
    EmailOutbox.findOneAndUpdate = originalFindOneAndUpdate;
    EmailOutbox.updateOne = originalUpdateOne;
    emailModule.sendOTPEmail = originalSendOTPEmail;
    if (originalEnv.NODE_ENV === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnv.NODE_ENV;
    if (originalEnv.JWT_SECRET === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalEnv.JWT_SECRET;
  });

  process.env.NODE_ENV = 'development';
  await outbox.enqueueEmail({
    recipient: item.recipient,
    template: item.template,
    payload: { otp: '123456' },
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });
  assert.equal(queuedItem.payload.otp, undefined);
  assert.equal(queuedItem.payload.otpEncryptionVersion, 1);
  assert.notEqual(queuedItem.payload.otpCiphertext, '123456');
  assert.ok(queuedItem.expiresAt > new Date());

  process.env.NODE_ENV = 'test';
  await outbox.processEmailOutbox();

  assert.deepEqual(deliveredOtp, { otp: '123456', purpose: 'password-reset' });
  assert.deepEqual(updates[0][1].$set.payload, {});
});

test('tampered encrypted OTP payloads are rejected', (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-outbox-encryption-key';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  const payload = outbox.encryptOtpPayload({ otp: '123456' });
  const tampered = { ...payload, otpCiphertext: Buffer.from('654321').toString('base64') };
  assert.throws(() => outbox.decryptOtpPayload(tampered));
});

test('expired OTPs are discarded instead of being sent on a delayed retry', async (t) => {
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  const originalUpdateMany = EmailOutbox.updateMany;
  const originalFind = EmailOutbox.find;
  const originalFindOneAndUpdate = EmailOutbox.findOneAndUpdate;
  const originalUpdateOne = EmailOutbox.updateOne;
  const updates = [];
  deliveredOtp = undefined;

  EmailOutbox.updateMany = async () => ({ modifiedCount: 0 });
  EmailOutbox.find = () => ({
    sort() { return this; },
    limit() { return this; },
    lean: async () => [{
      _id: 'expired-otp-id',
      recipient: 'learner@example.org',
      template: 'password-reset',
      createdAt: new Date(Date.now() - 11 * 60 * 1000),
      attempts: 1,
      payload: {},
    }],
  });
  EmailOutbox.findOneAndUpdate = async () => {
    throw new Error('expired OTP should not be claimed for delivery');
  };
  EmailOutbox.updateOne = async (...args) => {
    updates.push(args);
    return { modifiedCount: 1 };
  };
  t.after(() => {
    EmailOutbox.updateMany = originalUpdateMany;
    EmailOutbox.find = originalFind;
    EmailOutbox.findOneAndUpdate = originalFindOneAndUpdate;
    EmailOutbox.updateOne = originalUpdateOne;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  });

  await outbox.processEmailOutbox();

  assert.equal(deliveredOtp, undefined);
  assert.equal(updates[0][1].$set.status, 'expired');
  assert.deepEqual(updates[0][1].$set.payload, {});
});
