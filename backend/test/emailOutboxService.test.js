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
const originalSendSecurityEmail = emailModule.sendSecurityEmail;
let deliveredOtp;
emailModule.sendOTPEmail = async (_recipient, otp, purpose) => {
  deliveredOtp = { otp, purpose };
};
let deliveredInvitation;
let invitationDeliveryFailure = null;
emailModule.sendSecurityEmail = async (recipient, subject, message) => {
  if (invitationDeliveryFailure) throw invitationDeliveryFailure;
  deliveredInvitation = { recipient, subject, message };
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
    emailModule.sendSecurityEmail = originalSendSecurityEmail;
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

test('student invitation tokens are encrypted at rest and removed after delivery', async (t) => {
  const originalCreate = EmailOutbox.create;
  const originalUpdateMany = EmailOutbox.updateMany;
  const originalFind = EmailOutbox.find;
  const originalFindOneAndUpdate = EmailOutbox.findOneAndUpdate;
  const originalUpdateOne = EmailOutbox.updateOne;
  const previousNodeEnv = process.env.NODE_ENV;
  const previousJwtSecret = process.env.JWT_SECRET;
  const rawToken = 'd'.repeat(64);
  let queuedItem;
  let update;
  const item = {
    _id: 'queued-student-invitation-id',
    recipient: 'guardian@example.test',
    template: 'student-invitation',
    attempts: 0,
    relatedUserId: 'student-id',
  };

  EmailOutbox.create = async (data) => {
    queuedItem = data;
    return data;
  };
  EmailOutbox.updateMany = async () => ({ modifiedCount: 0 });
  EmailOutbox.find = () => ({
    sort() { return this; },
    limit() { return this; },
    lean: async () => [{ ...item, payload: queuedItem.payload, expiresAt: queuedItem.expiresAt }],
  });
  EmailOutbox.findOneAndUpdate = async () => ({
    ...item,
    attempts: 1,
    status: 'sending',
    payload: queuedItem.payload,
  });
  EmailOutbox.updateOne = async (...args) => {
    update = args;
    return { modifiedCount: 1 };
  };
  t.after(() => {
    EmailOutbox.create = originalCreate;
    EmailOutbox.updateMany = originalUpdateMany;
    EmailOutbox.find = originalFind;
    EmailOutbox.findOneAndUpdate = originalFindOneAndUpdate;
    EmailOutbox.updateOne = originalUpdateOne;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousJwtSecret;
  });

  process.env.JWT_SECRET = 'test-outbox-encryption-key';
  process.env.NODE_ENV = 'development';
  await outbox.enqueueEmail({
    recipient: item.recipient,
    template: 'student-invitation',
    relatedUserId: item.relatedUserId,
    expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
    payload: {
      token: rawToken,
      frontendUrl: 'https://school.example.test',
      name: 'Synthetic Student',
      schoolName: 'Synthetic School',
      loginEmail: 'synthetic.student@synthetic.test',
    },
  });
  assert.equal(queuedItem.payload.invitationEncryptionVersion, 1);
  assert.equal(JSON.stringify(queuedItem.payload).includes(rawToken), false);
  assert.equal(queuedItem.relatedUserId, item.relatedUserId);

  process.env.NODE_ENV = 'test';
  await outbox.processEmailOutbox();

  assert.equal(deliveredInvitation.recipient, item.recipient);
  assert.match(deliveredInvitation.message, new RegExp(rawToken));
  assert.match(deliveredInvitation.message, /synthetic\.student@synthetic\.test/);
  assert.deepEqual(update[1].$set.payload, {});
});

test('student invitation delivery failures stay encrypted and are retried', async (t) => {
  const originals = {
    create: EmailOutbox.create,
    updateMany: EmailOutbox.updateMany,
    find: EmailOutbox.find,
    findOneAndUpdate: EmailOutbox.findOneAndUpdate,
    updateOne: EmailOutbox.updateOne,
  };
  const previousNodeEnv = process.env.NODE_ENV;
  const previousJwtSecret = process.env.JWT_SECRET;
  const rawToken = 'f'.repeat(64);
  const updates = [];
  let queuedItem;
  let attempts = 0;
  EmailOutbox.create = async (data) => {
    queuedItem = data;
    return data;
  };
  EmailOutbox.updateMany = async () => ({ modifiedCount: 0 });
  EmailOutbox.find = () => ({
    sort() { return this; },
    limit() { return this; },
    lean: async () => [{
      _id: 'retrying-student-invitation-id',
      recipient: 'student@example.test',
      template: 'student-invitation',
      attempts,
      expiresAt: queuedItem.expiresAt,
      payload: queuedItem.payload,
    }],
  });
  EmailOutbox.findOneAndUpdate = async () => ({
    _id: 'retrying-student-invitation-id',
    recipient: 'student@example.test',
    template: 'student-invitation',
    attempts: ++attempts,
    status: 'sending',
    payload: queuedItem.payload,
  });
  EmailOutbox.updateOne = async (...args) => {
    updates.push(args);
    return { modifiedCount: 1 };
  };
  t.after(() => {
    EmailOutbox.create = originals.create;
    EmailOutbox.updateMany = originals.updateMany;
    EmailOutbox.find = originals.find;
    EmailOutbox.findOneAndUpdate = originals.findOneAndUpdate;
    EmailOutbox.updateOne = originals.updateOne;
    invitationDeliveryFailure = null;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousJwtSecret;
  });

  process.env.JWT_SECRET = 'test-outbox-encryption-key';
  process.env.NODE_ENV = 'development';
  await outbox.enqueueEmail({
    recipient: 'student@example.test',
    template: 'student-invitation',
    relatedUserId: 'student-id',
    payload: { token: rawToken, name: 'Retry Student', loginEmail: 'student@example.test' },
    expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
  });

  invitationDeliveryFailure = new Error('synthetic transient provider failure');
  process.env.NODE_ENV = 'test';
  await outbox.processEmailOutbox();

  assert.equal(updates[0][1].$set.status, 'failed');
  assert.equal(updates[0][1].$set.payload, undefined);
  assert.equal(updates[0][1].$set.lastError, 'synthetic transient provider failure');
  assert.equal(updates[0][1].$set.nextAttemptAt > new Date(), true);
  assert.equal(JSON.stringify(queuedItem.payload).includes(rawToken), false);

  invitationDeliveryFailure = null;
  await outbox.processEmailOutbox();

  assert.equal(updates[1][1].$set.status, 'sent');
  assert.deepEqual(updates[1][1].$set.payload, {});
  assert.match(deliveredInvitation.message, new RegExp(rawToken));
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

test('tampered student invitation payloads are rejected', (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-outbox-encryption-key';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  const payload = outbox.encryptStudentInvitationPayload({ token: 'e'.repeat(64) });
  const tampered = { ...payload, invitationCiphertext: Buffer.from('{"token":"x"}').toString('base64') };
  assert.throws(() => outbox.decryptStudentInvitationPayload(tampered));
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
