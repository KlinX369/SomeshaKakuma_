const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const Payment = require('../models/Payment');
const Transaction = require('../models/Transaction');
const PlatformTransaction = require('../models/PlatformTransaction');
const controller = require('../controllers/mpesaController');

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

const queryValue = (value) => ({
  select() { return this; },
  lean: async () => value,
});

test('school fee checkout requires real Daraja configuration and a callback-linked request', async (t) => {
  const originals = {
    create: Payment.create,
    isDarajaConfigured: controller.isDarajaConfigured,
    initiate: controller.initiateStudentFeeStkPush,
  };
  let created;
  let push;
  Payment.create = async (data) => {
    created = { _id: 'payment-id', ...data, async save() {} };
    return created;
  };
  controller.isDarajaConfigured = () => true;
  controller.initiateStudentFeeStkPush = async (request) => {
    push = request;
    return { checkoutRequestId: 'checkout-id', merchantRequestId: 'merchant-id', message: 'Prompt sent.' };
  };
  t.after(() => {
    Payment.create = originals.create;
    controller.isDarajaConfigured = originals.isDarajaConfigured;
    controller.initiateStudentFeeStkPush = originals.initiate;
  });

  const res = response();
  await controller.stkPush({
    user: {
      _id: '507f1f77bcf86cd799439011',
      schoolId: '507f1f77bcf86cd799439012',
    },
    body: { phone: '254712345678', amount: '1500', purpose: 'School fees' },
  }, res);

  assert.equal(res.statusCode, 202);
  assert.equal(created.amount, 1500);
  assert.match(created.callbackTokenHash, /^[a-f0-9]{64}$/);
  assert.equal(push.phone, '254712345678');
  assert.equal(push.amount, 1500);
  assert.equal(crypto.createHash('sha256').update(push.callbackToken).digest('hex'), created.callbackTokenHash);
  assert.equal(res.body.data.CheckoutRequestID, 'checkout-id');
});

test('school fee checkout does not create a fake success when Daraja is unconfigured', async (t) => {
  const originals = {
    create: Payment.create,
    isDarajaConfigured: controller.isDarajaConfigured,
  };
  let created = false;
  Payment.create = async () => { created = true; };
  controller.isDarajaConfigured = () => false;
  t.after(() => {
    Payment.create = originals.create;
    controller.isDarajaConfigured = originals.isDarajaConfigured;
  });

  const res = response();
  await controller.stkPush({
    user: { _id: '507f1f77bcf86cd799439011', schoolId: '507f1f77bcf86cd799439012' },
    body: { phone: '254712345678', amount: 1500 },
  }, res);

  assert.equal(res.statusCode, 503);
  assert.equal(created, false);
});

test('fee callback uses its one-time token and moves mismatched payments to review', async (t) => {
  const originalFindOne = Payment.findOne;
  const originalPaymentTransactionFindOne = Transaction.findOne;
  const originalPlatformTransactionFindOne = PlatformTransaction.findOne;
  const callbackToken = 'a'.repeat(64);
  const payment = {
    _id: 'payment-id',
    amount: 1500,
    phone: '254712345678',
    status: 'pending',
    feeSnapshot: { academicYear: '2026', term: 'term1', expectedTotal: 1500, paidBeforeThisPayment: 0 },
    async save() {},
  };
  let query;
  Payment.findOne = async (filter) => { query = filter; return payment; };
  Transaction.findOne = () => queryValue(null);
  PlatformTransaction.findOne = () => queryValue(null);
  t.after(() => {
    Payment.findOne = originalFindOne;
    Transaction.findOne = originalPaymentTransactionFindOne;
    PlatformTransaction.findOne = originalPlatformTransactionFindOne;
  });

  const res = response();
  await controller.callback({
    query: { callbackToken },
    body: {
      Body: {
        stkCallback: {
          CheckoutRequestID: 'checkout-id',
          ResultCode: 0,
          ResultDesc: 'Success',
          CallbackMetadata: {
            Item: [
              { Name: 'MpesaReceiptNumber', Value: 'QWE1234567' },
              { Name: 'Amount', Value: 100 },
              { Name: 'PhoneNumber', Value: 254712345678 },
            ],
          },
        },
      },
    },
  }, res);

  assert.equal(query.callbackTokenHash, crypto.createHash('sha256').update(callbackToken).digest('hex'));
  assert.equal(payment.status, 'review');
  assert.equal(res.statusCode, 200);
});

test('a matching fee callback confirms payment and creates its ledger transaction', async (t) => {
  const originals = {
    paymentFindOne: Payment.findOne,
    transactionFindOne: Transaction.findOne,
    platformTransactionFindOne: PlatformTransaction.findOne,
    transactionUpsert: Transaction.findOneAndUpdate,
  };
  const callbackToken = 'b'.repeat(64);
  const payment = {
    _id: 'payment-id',
    amount: 1500,
    phone: '254712345678',
    status: 'pending',
    schoolId: 'school-id',
    studentId: 'student-id',
    feeSnapshot: { academicYear: '2026', term: 'term1', expectedTotal: 1500, paidBeforeThisPayment: 0 },
    async save() {},
  };
  let transaction;
  Payment.findOne = async () => payment;
  Transaction.findOne = () => queryValue(null);
  PlatformTransaction.findOne = () => queryValue(null);
  Transaction.findOneAndUpdate = async (filter, update) => {
    transaction = { filter, update };
    return { receiptNo: filter.receiptNo, ...update.$setOnInsert };
  };
  t.after(() => {
    Payment.findOne = originals.paymentFindOne;
    Transaction.findOne = originals.transactionFindOne;
    PlatformTransaction.findOne = originals.platformTransactionFindOne;
    Transaction.findOneAndUpdate = originals.transactionUpsert;
  });

  const res = response();
  await controller.callback({
    query: { callbackToken },
    body: {
      Body: {
        stkCallback: {
          CheckoutRequestID: 'checkout-id',
          ResultCode: 0,
          ResultDesc: 'Success',
          CallbackMetadata: {
            Item: [
              { Name: 'MpesaReceiptNumber', Value: 'QWE1234567' },
              { Name: 'Amount', Value: 1500 },
              { Name: 'PhoneNumber', Value: 254712345678 },
            ],
          },
        },
      },
    },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(payment.status, 'success');
  assert.equal(payment.mpesaReceiptNumber, 'QWE1234567');
  assert.equal(transaction.filter.receiptNo, 'MP-QWE1234567');
  assert.equal(transaction.update.$setOnInsert.paymentId, 'payment-id');
});
