const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const PlatformFinanceAccount = require('../models/PlatformFinanceAccount');
const PlatformTransaction = require('../models/PlatformTransaction');
const PlatformWithdrawal = require('../models/PlatformWithdrawal');
const controller = require('../controllers/platformBillingController');
const PlatformDonation = require('../models/PlatformDonation');
const mpesaController = require('../controllers/mpesaController');

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test('platform prices reject fractional or over-limit amounts before writing', async (t) => {
  const originalUpdate = require('../models/PlatformPricing').findOneAndUpdate;
  let updateCalled = false;
  require('../models/PlatformPricing').findOneAndUpdate = async () => {
    updateCalled = true;
    throw new Error('Invalid pricing must not reach persistence.');
  };
  t.after(() => {
    require('../models/PlatformPricing').findOneAndUpdate = originalUpdate;
  });

  const res = response();
  await controller.updatePricing({
    body: { institutionAnnualPrice: 1000.5, organizationAnnualPrice: 5000, isActive: true },
    user: { _id: 'admin-id' },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(updateCalled, false);
});

test('public donation checkout stores only token hashes and starts an M-Pesa prompt', async (t) => {
  const originals = {
    donationCreate: PlatformDonation.create,
    isDarajaConfigured: mpesaController.isDarajaConfigured,
    initiateDonationStkPush: mpesaController.initiateDonationStkPush,
  };
  let createdDonation;
  let pushRequest;
  PlatformDonation.create = async ([data]) => {
    createdDonation = {
      _id: 'donation-id',
      ...data,
      save: async () => {},
    };
    return [createdDonation];
  };
  mpesaController.isDarajaConfigured = () => true;
  mpesaController.initiateDonationStkPush = async (data) => {
    pushRequest = data;
    return {
      checkoutRequestId: 'checkout-id',
      merchantRequestId: 'merchant-id',
      message: 'STK prompt sent.',
    };
  };
  t.after(() => {
    PlatformDonation.create = originals.donationCreate;
    mpesaController.isDarajaConfigured = originals.isDarajaConfigured;
    mpesaController.initiateDonationStkPush = originals.initiateDonationStkPush;
  });

  const res = response();
  await controller.createPublicDonation({
    body: {
      amount: '1500',
      donorName: 'Community Fund',
      donorEmail: 'donor@example.org',
      phone: '254712345678',
    },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(pushRequest.phone, '254712345678');
  assert.equal(pushRequest.amount, 1500);
  assert.match(pushRequest.callbackToken, /^[a-f0-9]{64}$/);
  assert.equal(
    createdDonation.callbackTokenHash,
    require('node:crypto').createHash('sha256').update(pushRequest.callbackToken).digest('hex')
  );
  assert.match(createdDonation.statusTokenHash, /^[a-f0-9]{64}$/);
  assert.equal(res.body.donationId, 'donation-id');
  assert.match(res.body.statusToken, /^[a-f0-9]{64}$/);
  assert.equal(Object.prototype.hasOwnProperty.call(res.body, 'callbackToken'), false);
});

test('public donation status returns the confirmed M-Pesa receipt to the token holder', async (t) => {
  const originalFindOne = PlatformDonation.findOne;
  const statusToken = 'd'.repeat(64);
  PlatformDonation.findOne = () => ({
    select: async () => ({
      status: 'confirmed',
      paymentStatus: 'success',
      amount: 1500,
      amountReceived: 1500,
      currency: 'KES',
      mpesaReceiptNumber: 'DON1234567',
      paidAt: new Date('2026-12-08T00:00:00.000Z'),
    }),
  });
  t.after(() => {
    PlatformDonation.findOne = originalFindOne;
  });

  const res = response();
  await controller.getPublicDonationStatus({
    params: { id: '507f1f77bcf86cd799439011' },
    get: (name) => name === 'X-Donation-Token' ? statusToken : '',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.status, 'confirmed');
  assert.equal(res.body.receipt, 'DON1234567');
  assert.equal(res.body.amountReceived, 1500);
});

test('license periods calculate monthly, yearly, and lifetime expirations correctly', () => {
  const start = new Date('2026-01-31T12:30:00.000Z');
  assert.equal(
    controller.expiryForPeriod(start, 'monthly').toISOString(),
    '2026-02-28T12:30:00.000Z'
  );
  assert.equal(
    controller.expiryForPeriod(new Date('2024-02-29T12:30:00.000Z'), 'yearly').toISOString(),
    '2025-02-28T12:30:00.000Z'
  );
  assert.equal(controller.expiryForPeriod(start, 'lifetime'), null);
});

test('verified payment reactivates a frozen tenant without replacing tenant records', async (t) => {
  const PlatformPricing = require('../models/PlatformPricing');
  const School = require('../models/School');
  const Staff = require('../models/Schema');
  const originals = {
    startSession: mongoose.startSession,
    pricingFindOne: PlatformPricing.findOne,
    schoolFindOne: School.findOne,
    staffFindOne: Staff.findOne,
    licenseFindOne: require('../models/PlatformLicense').findOne,
    transactionFindOne: PlatformTransaction.findOne,
    transactionCreate: PlatformTransaction.create,
    accountUpdate: PlatformFinanceAccount.updateOne,
  };
  const license = {
    status: 'frozen',
    billingPeriod: 'yearly',
    expiresAt: new Date('2026-03-01T00:00:00.000Z'),
    isComplimentary: false,
    save: async () => {},
  };
  let createdTransaction;
  PlatformPricing.findOne = () => ({ lean: async () => ({ institutionAnnualPrice: 24000 }) });
  School.findOne = () => ({ select: async () => ({
    _id: '64b000000000000000000001',
    name: 'Test School',
    code: 'TEST',
  }) });
  Staff.findOne = () => ({
    select() { return this; },
    sort() { return this; },
    lean: async () => ({ email: 'admin@example.org' }),
  });
  require('../models/PlatformLicense').findOne = () => ({
    session: async () => license,
  });
  PlatformTransaction.findOne = () => ({ session: async () => null });
  PlatformTransaction.create = async ([transaction]) => {
    createdTransaction = transaction;
    return [transaction];
  };
  PlatformFinanceAccount.updateOne = async () => ({ modifiedCount: 1 });
  mongoose.startSession = async () => ({
    withTransaction: async (callback) => callback(),
    endSession: async () => {},
  });
  t.after(() => {
    mongoose.startSession = originals.startSession;
    PlatformPricing.findOne = originals.pricingFindOne;
    School.findOne = originals.schoolFindOne;
    Staff.findOne = originals.staffFindOne;
    require('../models/PlatformLicense').findOne = originals.licenseFindOne;
    PlatformTransaction.findOne = originals.transactionFindOne;
    PlatformTransaction.create = originals.transactionCreate;
    PlatformFinanceAccount.updateOne = originals.accountUpdate;
  });

  const res = response();
  await controller.renewTenantLicense({
    params: { tenantType: 'institution', tenantId: '64b000000000000000000001' },
    user: { _id: 'system-admin-id' },
    body: {
      billingPeriod: 'yearly',
      providerReference: 'BANK-RECEIPT-001',
      amount: 24000,
      providerStatementChecked: true,
    },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(license.status, 'active');
  assert.equal(license.freezeReason, '');
  assert.equal(license.frozenAt, null);
  assert.equal(license.lastPaymentReference, 'BANK-RECEIPT-001');
  assert.equal(license.lastPaymentAmount, 24000);
  assert.equal(createdTransaction.category, 'subscription_payment');
  assert.equal(createdTransaction.providerReference, 'BANK-RECEIPT-001');
});

test('platform withdrawal requests cannot reserve more than the available balance', async (t) => {
  const originals = {
    startSession: mongoose.startSession,
    accountUpdate: PlatformFinanceAccount.updateOne,
    withdrawalCreate: PlatformWithdrawal.create,
  };
  let updateCalls = 0;
  let withdrawalCreated = false;
  mongoose.startSession = async () => ({
    withTransaction: async (callback) => callback(),
    endSession: async () => {},
  });
  PlatformFinanceAccount.updateOne = async () => {
    updateCalls += 1;
    return { modifiedCount: updateCalls === 1 ? 1 : 0 };
  };
  PlatformWithdrawal.create = async () => {
    withdrawalCreated = true;
    return [{ _id: 'withdrawal-id' }];
  };
  t.after(() => {
    mongoose.startSession = originals.startSession;
    PlatformFinanceAccount.updateOne = originals.accountUpdate;
    PlatformWithdrawal.create = originals.withdrawalCreate;
  });

  const res = response();
  await controller.requestWithdrawal({
    user: { _id: 'admin-id' },
    body: {
      amount: 100,
      payeeName: 'Finance',
      payoutMethod: 'mpesa',
      payoutDestination: '254712345678',
      reason: 'Approved operating expense',
    },
  }, res);

  assert.equal(res.statusCode, 409);
  assert.equal(updateCalls, 2);
  assert.equal(withdrawalCreated, false);
});

test('platform withdrawal requests reject invalid payout destinations before opening a transaction', async (t) => {
  const originalStartSession = mongoose.startSession;
  let sessionStarted = false;
  mongoose.startSession = async () => {
    sessionStarted = true;
    throw new Error('Invalid payout data must not start a transaction.');
  };
  t.after(() => {
    mongoose.startSession = originalStartSession;
  });

  const res = response();
  await controller.requestWithdrawal({
    user: { _id: 'admin-id' },
    body: {
      amount: 100,
      payeeName: 'Finance',
      payoutMethod: 'mpesa',
      payoutDestination: '0712345678',
      reason: 'Approved operating expense',
    },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(sessionStarted, false);
});

test('donations require reconciliation before crediting the ledger', async (t) => {
  const originalStartSession = mongoose.startSession;
  let sessionStarted = false;
  mongoose.startSession = async () => {
    sessionStarted = true;
    throw new Error('Unreconciled donations must not open a transaction.');
  };
  t.after(() => {
    mongoose.startSession = originalStartSession;
  });

  const res = response();
  await controller.recordDonation({
    user: { _id: 'admin-id' },
    body: {
      amount: 1000,
      donorName: 'Community Fund',
      providerReference: 'DONATION-001',
      description: 'Learning materials donation',
      providerStatementChecked: false,
    },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(sessionStarted, false);
});

test('reconciled donations credit platform balances and create an idempotent credit transaction', async (t) => {
  const originals = {
    startSession: mongoose.startSession,
    accountUpdate: PlatformFinanceAccount.updateOne,
    transactionFind: PlatformTransaction.findOne,
    transactionCreate: PlatformTransaction.create,
  };
  const balanceUpdates = [];
  let createdTransaction;
  mongoose.startSession = async () => ({
    withTransaction: async (callback) => callback(),
    endSession: async () => {},
  });
  PlatformFinanceAccount.updateOne = async (...args) => {
    balanceUpdates.push(args);
    return { modifiedCount: 1 };
  };
  PlatformTransaction.findOne = () => ({ session: async () => null });
  PlatformTransaction.create = async ([transaction]) => {
    createdTransaction = transaction;
    return [transaction];
  };
  t.after(() => {
    mongoose.startSession = originals.startSession;
    PlatformFinanceAccount.updateOne = originals.accountUpdate;
    PlatformTransaction.findOne = originals.transactionFind;
    PlatformTransaction.create = originals.transactionCreate;
  });

  const res = response();
  await controller.recordDonation({
    user: { _id: 'admin-id' },
    body: {
      amount: 1000,
      donorName: 'Community Fund',
      donorEmail: 'donor@example.org',
      providerReference: 'DONATION-002',
      description: 'Learning materials donation',
      providerStatementChecked: true,
    },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(balanceUpdates.length, 2);
  assert.equal(balanceUpdates[1][1].$inc.availableBalance, 1000);
  assert.equal(balanceUpdates[1][1].$inc.totalReceived, 1000);
  assert.equal(createdTransaction.direction, 'credit');
  assert.equal(createdTransaction.category, 'donation');
  assert.equal(createdTransaction.providerReference, 'DONATION-002');
  assert.match(createdTransaction.idempotencyKey, /^donation:/);
});

test('review donations are credited only after an administrator confirms the provider statement', async (t) => {
  const originals = {
    startSession: mongoose.startSession,
    donationFindOne: PlatformDonation.findOne,
    transactionFindOne: PlatformTransaction.findOne,
    transactionCreate: PlatformTransaction.create,
    accountUpdate: PlatformFinanceAccount.updateOne,
  };
  const donation = {
    _id: '507f1f77bcf86cd799439011',
    donorName: 'Community Fund',
    donorEmail: '',
    currency: 'KES',
    status: 'payment_review',
    paymentStatus: 'review',
    save: async () => {},
  };
  let createdTransaction;
  mongoose.startSession = async () => ({
    withTransaction: async (callback) => callback(),
    endSession: async () => {},
  });
  PlatformDonation.findOne = () => ({ session: async () => donation });
  PlatformTransaction.findOne = () => ({ session: async () => null });
  PlatformTransaction.create = async ([transaction]) => {
    createdTransaction = transaction;
    return [transaction];
  };
  PlatformFinanceAccount.updateOne = async () => ({ modifiedCount: 1 });
  t.after(() => {
    mongoose.startSession = originals.startSession;
    PlatformDonation.findOne = originals.donationFindOne;
    PlatformTransaction.findOne = originals.transactionFindOne;
    PlatformTransaction.create = originals.transactionCreate;
    PlatformFinanceAccount.updateOne = originals.accountUpdate;
  });

  const res = response();
  await controller.reconcileDonation({
    params: { id: '507f1f77bcf86cd799439011' },
    user: { _id: 'admin-id' },
    body: {
      providerReference: 'DONATION-REC-01',
      verifiedAmount: 1250,
      providerStatementChecked: true,
    },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(donation.status, 'confirmed');
  assert.equal(donation.paymentStatus, 'success');
  assert.equal(donation.amountReceived, 1250);
  assert.equal(donation.mpesaReceiptNumber, 'DONATION-REC-01');
  assert.equal(createdTransaction.category, 'donation');
  assert.equal(createdTransaction.amount, 1250);
});
