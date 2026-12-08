const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const PlatformCoursePayment = require('../models/PlatformCoursePayment');
const PlatformTransaction = require('../models/PlatformTransaction');
const Transaction = require('../models/Transaction');
const { processCourseCertificateCallback } = require('../services/platformCoursePaymentService');

test('certificate callback moves amount or phone mismatches to reconciliation', async (t) => {
  const originals = {
    startSession: mongoose.startSession,
    paymentFindOne: PlatformCoursePayment.findOne,
    transactionFindOne: Transaction.findOne,
    platformTransactionFindOne: PlatformTransaction.findOne,
  };
  const payment = {
    checkoutRequestId: 'checkout-1',
    callbackTokenHash: require('node:crypto').createHash('sha256').update('a'.repeat(64)).digest('hex'),
    status: 'pending',
    amount: 1500,
    phone: '254712345678',
    async save() {},
  };
  let saved = false;
  payment.save = async function save() { saved = true; };

  mongoose.startSession = async () => ({
    async withTransaction(callback) { await callback(); },
    async endSession() {},
  });
  PlatformCoursePayment.findOne = () => ({
    session: async () => payment,
  });
  PlatformTransaction.findOne = () => ({
    session: async () => null,
  });
  Transaction.findOne = () => ({
    session: async () => null,
  });
  t.after(() => {
    mongoose.startSession = originals.startSession;
    PlatformCoursePayment.findOne = originals.paymentFindOne;
    Transaction.findOne = originals.transactionFindOne;
    PlatformTransaction.findOne = originals.platformTransactionFindOne;
  });

  const found = await processCourseCertificateCallback({
    CheckoutRequestID: 'checkout-1',
    ResultCode: 0,
    ResultDesc: 'Success',
    CallbackMetadata: {
      Item: [
        { Name: 'MpesaReceiptNumber', Value: 'RCP123' },
        { Name: 'Amount', Value: 1400 },
        { Name: 'PhoneNumber', Value: 254700000000 },
      ],
    },
  }, { Body: {} }, 'a'.repeat(64));

  assert.equal(found, true);
  assert.equal(payment.status, 'review');
  assert.equal(saved, true);
  assert.equal(payment.mpesaReceiptNumber, 'RCP123');
});
