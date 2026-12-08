const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const Payment = require('../models/Payment');
const PlatformPurchase = require('../models/PlatformPurchase');
const PlatformDonation = require('../models/PlatformDonation');
const PlatformTransaction = require('../models/PlatformTransaction');
const PlatformFinanceAccount = require('../models/PlatformFinanceAccount');
const controller = require('../controllers/mpesaController');

test('a matching Daraja purchase callback records the receipt and credits the ledger for approval', async (t) => {
  const originals = {
    startSession: mongoose.startSession,
    paymentFindOne: Payment.findOne,
    donationFindOne: PlatformDonation.findOne,
    purchaseFindOne: PlatformPurchase.findOne,
    transactionFindOne: PlatformTransaction.findOne,
    transactionCreate: PlatformTransaction.create,
    accountUpdate: PlatformFinanceAccount.updateOne,
  };
  const callbackToken = 'a'.repeat(64);
  const purchase = {
    _id: 'purchase-id',
    phone: '254712345678',
    amount: 2500,
    paymentStatus: 'pending',
    callbackTokenHash: require('node:crypto').createHash('sha256').update(callbackToken).digest('hex'),
    save: async () => {},
  };
  let createdTransaction;
  const accountUpdates = [];
  mongoose.startSession = async () => ({
    withTransaction: async (callback) => callback(),
    endSession: async () => {},
  });
  Payment.findOne = async () => null;
  PlatformDonation.findOne = () => ({ session: async () => null });
  PlatformPurchase.findOne = () => ({
    session: async () => purchase,
  });
  PlatformTransaction.findOne = () => ({
    session: async () => null,
  });
  PlatformTransaction.create = async ([transaction]) => {
    createdTransaction = transaction;
    return [transaction];
  };
  PlatformFinanceAccount.updateOne = async (...args) => {
    accountUpdates.push(args);
    return { modifiedCount: 1 };
  };
  t.after(() => {
    mongoose.startSession = originals.startSession;
    Payment.findOne = originals.paymentFindOne;
    PlatformDonation.findOne = originals.donationFindOne;
    PlatformPurchase.findOne = originals.purchaseFindOne;
    PlatformTransaction.findOne = originals.transactionFindOne;
    PlatformTransaction.create = originals.transactionCreate;
    PlatformFinanceAccount.updateOne = originals.accountUpdate;
  });

  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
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
              { Name: 'Amount', Value: 2500 },
              { Name: 'PhoneNumber', Value: 254712345678 },
            ],
          },
        },
      },
    },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(purchase.paymentStatus, 'success');
  assert.equal(purchase.status, 'pending_approval');
  assert.equal(purchase.amountReceived, 2500);
  assert.equal(purchase.mpesaReceiptNumber, 'QWE1234567');
  assert.equal(createdTransaction.category, 'subscription_payment');
  assert.equal(createdTransaction.providerReference, 'QWE1234567');
  assert.equal(accountUpdates[0][1].$inc.availableBalance, 2500);
});

test('a matching Daraja donation callback confirms the donation and credits the ledger', async (t) => {
  const originals = {
    startSession: mongoose.startSession,
    paymentFindOne: Payment.findOne,
    donationFindOne: PlatformDonation.findOne,
    purchaseFindOne: PlatformPurchase.findOne,
    transactionFindOne: PlatformTransaction.findOne,
    transactionCreate: PlatformTransaction.create,
    accountUpdate: PlatformFinanceAccount.updateOne,
  };
  const callbackToken = 'b'.repeat(64);
  const donation = {
    _id: 'donation-id',
    donorName: 'Community Fund',
    donorEmail: 'donor@example.org',
    phone: '254712345678',
    amount: 1200,
    currency: 'KES',
    paymentStatus: 'pending',
    callbackTokenHash: require('node:crypto').createHash('sha256').update(callbackToken).digest('hex'),
    save: async () => {},
  };
  let createdTransaction;
  const accountUpdates = [];
  mongoose.startSession = async () => ({
    withTransaction: async (callback) => callback(),
    endSession: async () => {},
  });
  Payment.findOne = async () => null;
  PlatformDonation.findOne = () => ({ session: async () => donation });
  PlatformPurchase.findOne = () => ({ session: async () => null });
  PlatformTransaction.findOne = () => ({ session: async () => null });
  PlatformTransaction.create = async ([transaction]) => {
    createdTransaction = transaction;
    return [transaction];
  };
  PlatformFinanceAccount.updateOne = async (...args) => {
    accountUpdates.push(args);
    return { modifiedCount: 1 };
  };
  t.after(() => {
    mongoose.startSession = originals.startSession;
    Payment.findOne = originals.paymentFindOne;
    PlatformDonation.findOne = originals.donationFindOne;
    PlatformPurchase.findOne = originals.purchaseFindOne;
    PlatformTransaction.findOne = originals.transactionFindOne;
    PlatformTransaction.create = originals.transactionCreate;
    PlatformFinanceAccount.updateOne = originals.accountUpdate;
  });

  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await controller.callback({
    query: { callbackToken },
    body: {
      Body: {
        stkCallback: {
          CheckoutRequestID: 'donation-checkout-id',
          ResultCode: 0,
          ResultDesc: 'Success',
          CallbackMetadata: {
            Item: [
              { Name: 'MpesaReceiptNumber', Value: 'DON1234567' },
              { Name: 'Amount', Value: 1200 },
              { Name: 'PhoneNumber', Value: 254712345678 },
            ],
          },
        },
      },
    },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(donation.status, 'confirmed');
  assert.equal(donation.paymentStatus, 'success');
  assert.equal(donation.mpesaReceiptNumber, 'DON1234567');
  assert.equal(createdTransaction.category, 'donation');
  assert.equal(createdTransaction.donationId, donation._id);
  assert.equal(createdTransaction.providerReference, 'DON1234567');
  assert.equal(accountUpdates[0][1].$inc.totalReceived, 1200);
});

test('M-Pesa does not confirm a donation when callback amount is mismatched', async (t) => {
  const originals = {
    startSession: mongoose.startSession,
    paymentFindOne: Payment.findOne,
    donationFindOne: PlatformDonation.findOne,
    purchaseFindOne: PlatformPurchase.findOne,
    transactionFindOne: PlatformTransaction.findOne,
    transactionCreate: PlatformTransaction.create,
    accountUpdate: PlatformFinanceAccount.updateOne,
  };
  const callbackToken = 'c'.repeat(64);
  const donation = {
    _id: 'donation-id',
    phone: '254712345678',
    amount: 1200,
    paymentStatus: 'pending',
    save: async () => {},
  };
  let ledgerWrite = false;
  mongoose.startSession = async () => ({
    withTransaction: async (callback) => callback(),
    endSession: async () => {},
  });
  Payment.findOne = async () => null;
  PlatformDonation.findOne = () => ({ session: async () => donation });
  PlatformPurchase.findOne = () => ({ session: async () => null });
  PlatformTransaction.findOne = () => ({ session: async () => null });
  PlatformTransaction.create = async () => { ledgerWrite = true; return []; };
  PlatformFinanceAccount.updateOne = async () => { ledgerWrite = true; };
  t.after(() => {
    mongoose.startSession = originals.startSession;
    Payment.findOne = originals.paymentFindOne;
    PlatformDonation.findOne = originals.donationFindOne;
    PlatformPurchase.findOne = originals.purchaseFindOne;
    PlatformTransaction.findOne = originals.transactionFindOne;
    PlatformTransaction.create = originals.transactionCreate;
    PlatformFinanceAccount.updateOne = originals.accountUpdate;
  });

  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await controller.callback({
    query: { callbackToken },
    body: {
      Body: {
        stkCallback: {
          CheckoutRequestID: 'donation-checkout-id',
          ResultCode: 0,
          ResultDesc: 'Success',
          CallbackMetadata: {
            Item: [
              { Name: 'MpesaReceiptNumber', Value: 'DON1234567' },
              { Name: 'Amount', Value: 100 },
              { Name: 'PhoneNumber', Value: 254712345678 },
            ],
          },
        },
      },
    },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(donation.status, 'payment_review');
  assert.equal(donation.paymentStatus, 'review');
  assert.equal(ledgerWrite, false);
});

test('platform callbacks without a matching one-time token do not touch platform payments', async (t) => {
  const originals = {
    paymentFindOne: Payment.findOne,
    donationFindOne: PlatformDonation.findOne,
    purchaseFindOne: PlatformPurchase.findOne,
  };
  let platformLookups = 0;
  Payment.findOne = async () => null;
  PlatformDonation.findOne = () => {
    platformLookups += 1;
    throw new Error('Untrusted callbacks must not look up donations.');
  };
  PlatformPurchase.findOne = () => {
    platformLookups += 1;
    throw new Error('Untrusted callbacks must not look up purchases.');
  };
  t.after(() => {
    Payment.findOne = originals.paymentFindOne;
    PlatformDonation.findOne = originals.donationFindOne;
    PlatformPurchase.findOne = originals.purchaseFindOne;
  });

  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await controller.callback({
    body: { Body: { stkCallback: { CheckoutRequestID: 'untrusted-checkout', ResultCode: 0 } } },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(platformLookups, 0);
});
