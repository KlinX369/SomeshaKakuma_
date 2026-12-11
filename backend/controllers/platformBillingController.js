const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const PlatformPricing = require('../models/PlatformPricing');
const PlatformPurchase = require('../models/PlatformPurchase');
const PlatformDonation = require('../models/PlatformDonation');
const PlatformWithdrawal = require('../models/PlatformWithdrawal');
const PlatformTransaction = require('../models/PlatformTransaction');
const PlatformFinanceAccount = require('../models/PlatformFinanceAccount');
const PlatformLicense = require('../models/PlatformLicense');
const School = require('../models/School');
const Staff = require('../models/Schema');
const mpesaController = require('./mpesaController');
const { invalidateTenantAccessCache } = require('../middleware/authMiddleware');
const {
  creditSubscriptionPayment,
  creditPlatformDonation,
} = require('../services/platformFinanceService');
const { sendSecurityEmail } = require('../utils/sendEmail');
exports.expiryForPeriod = expiryForPeriod;

const INVITATION_TTL_MS = 48 * 60 * 60 * 1000;
const PURCHASE_STATUS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ACTIVE_PURCHASE_STATES = [
  'payment_pending',
  'payment_review',
  'awaiting_payment_verification',
  'pending_approval',
  'provisioning',
];
const BILLING_PERIODS = ['monthly', 'yearly', 'lifetime'];
const MAX_DARAJA_AMOUNT = 150000;

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function requireDarajaCheckout() {
  const readiness = mpesaController.getDarajaReadiness();
  if (!readiness.ready) {
    throw httpError(
      503,
      `M-Pesa checkout is not ready. Missing or invalid backend settings: ${readiness.missingSettings.join(', ')}.`
    );
  }
}

function sendError(res, error, tag) {
  if (error.code === 11000) {
    return res.status(409).json({ message: 'A record with these details already exists.' });
  }
  if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
  console.error(tag, error);
  return res.status(500).json({ message: 'The billing request could not be completed.' });
}

async function withMongoTransaction(callback) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await callback(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

function normalizeContact(body, tenantType) {
  const result = {
    tenantType,
    adminName: String(body.adminName || '').trim(),
    adminEmail: String(body.adminEmail || '').trim().toLowerCase(),
    phone: String(body.phone || '').replace(/[^\d]/g, ''),
    schoolName: '',
    schoolCode: '',
    schoolAddress: '',
    organizationName: '',
    organizationAddress: '',
  };
  if (!result.adminName || result.adminName.length > 120 || !isEmail(result.adminEmail) || result.adminEmail.length > 254) {
    throw httpError(400, 'Enter a valid administrator name and email address.');
  }
  if (!/^254\d{9}$/.test(result.phone)) {
    throw httpError(400, 'Enter a Kenyan phone number in 254XXXXXXXXX format.');
  }

  if (tenantType === 'institution') {
    result.schoolName = String(body.schoolName || '').trim();
    result.schoolCode = String(body.schoolCode || '').trim().toUpperCase();
    result.schoolAddress = String(body.address || '').trim();
    if (
      !result.schoolName
      || result.schoolName.length > 200
      || !/^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(result.schoolCode)
      || result.schoolAddress.length > 500
    ) {
      throw httpError(400, 'Enter a valid institution name, institution code, and address.');
    }
  } else if (tenantType === 'organization') {
    result.organizationName = String(body.organizationName || '').trim();
    result.organizationAddress = String(body.address || '').trim();
    if (!result.organizationName || result.organizationName.length > 200 || result.organizationAddress.length > 500) {
      throw httpError(400, 'Enter a valid organization name and address.');
    }
  } else {
    throw httpError(400, 'Choose institution or organization access.');
  }
  return result;
}

function normalizeBillingPeriod(value) {
  const period = value === 'annual' ? 'yearly' : String(value || '');
  if (!BILLING_PERIODS.includes(period)) {
    throw httpError(400, 'Choose monthly, yearly, or lifetime access.');
  }
  return period;
}

function priceField(tenantType, billingPeriod) {
  const tenantPrefix = tenantType === 'institution' ? 'institution' : 'organization';
  const periodSuffix = billingPeriod === 'yearly' ? 'Annual' : billingPeriod === 'monthly' ? 'Monthly' : 'Lifetime';
  return `${tenantPrefix}${periodSuffix}Price`;
}

function expiryForPeriod(startDate, billingPeriod) {
  if (billingPeriod === 'lifetime') return null;
  const monthOffset = billingPeriod === 'monthly' ? 1 : 12;
  const start = new Date(startDate);
  const day = start.getUTCDate();
  const expiresAt = new Date(start);
  expiresAt.setUTCDate(1);
  expiresAt.setUTCMonth(expiresAt.getUTCMonth() + monthOffset);
  const lastDayOfMonth = new Date(
    Date.UTC(expiresAt.getUTCFullYear(), expiresAt.getUTCMonth() + 1, 0)
  ).getUTCDate();
  expiresAt.setUTCDate(Math.min(day, lastDayOfMonth));
  return expiresAt;
}

async function getActivePrice(tenantType, requestedPeriod, requirePublicCheckout = false) {
  const billingPeriod = normalizeBillingPeriod(requestedPeriod);
  const pricing = await PlatformPricing.findOne({ key: 'default' }).lean();
  if (requirePublicCheckout && !pricing?.isActive) {
    throw httpError(409, 'Online software purchases are paused. Ask the System Administrator to activate public checkout.');
  }
  const amount = pricing?.[priceField(tenantType, billingPeriod)];
  if (!Number.isSafeInteger(amount) || amount < 1) {
    throw httpError(409, 'The system administrator has not configured this license price yet.');
  }
  return { amount, currency: 'KES', billingPeriod };
}

function purchaseView(purchase) {
  return {
    id: String(purchase._id),
    tenantType: purchase.tenantType,
    schoolName: purchase.schoolName,
    schoolCode: purchase.schoolCode,
    organizationName: purchase.organizationName,
    adminName: purchase.adminName,
    adminEmail: purchase.adminEmail,
    phone: purchase.phone,
    amount: purchase.amount,
    billingPeriod: purchase.billingPeriod === 'annual' ? 'yearly' : purchase.billingPeriod,
    amountReceived: purchase.amountReceived,
    currency: purchase.currency,
    source: purchase.source,
    paymentMethod: purchase.paymentMethod,
    paymentStatus: purchase.paymentStatus,
    status: purchase.status,
    paymentReference: purchase.mpesaReceiptNumber || purchase.paymentReference || '',
    paidAt: purchase.paidAt,
    createdAt: purchase.createdAt,
    approvedAt: purchase.approvedAt,
    licenseExpiresAt: purchase.licenseExpiresAt,
    credentialEmailStatus: purchase.credentialEmailStatus,
    organizationAdminId: purchase.organizationAdminId,
    schoolId: purchase.schoolId,
    schoolAdminId: purchase.schoolAdminId,
  };
}

async function sendInvitation({ email, name, token, workspaceName }) {
  const frontendUrl = String(process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
  const invitationUrl = `${frontendUrl}/accept-invite?token=${encodeURIComponent(token)}`;
  await sendSecurityEmail(
    email,
    `Set up your ${workspaceName} administrator account`,
    `Hello ${name},\n\nAccess for ${workspaceName} on SomeshaKakuma has been approved. Use this one-time link within 48 hours to set your password:\n\n${invitationUrl}\n\nIf you did not expect this invitation, contact your platform administrator.`
  );
}

exports.getPublicPricing = async (_req, res) => {
  try {
    const pricing = await PlatformPricing.findOne({ key: 'default' })
      .select('currency institutionMonthlyPrice institutionAnnualPrice institutionLifetimePrice organizationMonthlyPrice organizationAnnualPrice organizationLifetimePrice isActive')
      .lean();
    const gateway = mpesaController.getDarajaReadiness();
    const pricesConfigured = Boolean(
      pricing
      && [
        pricing.institutionMonthlyPrice,
        pricing.institutionAnnualPrice,
        pricing.institutionLifetimePrice,
        pricing.organizationMonthlyPrice,
        pricing.organizationAnnualPrice,
        pricing.organizationLifetimePrice,
      ].every((price) => Number.isSafeInteger(price) && price >= 1)
    );
    const checkoutBlockers = [];
    if (!pricing?.isActive) checkoutBlockers.push('Public software checkout is paused by the System Administrator.');
    if (!gateway.ready) checkoutBlockers.push('M-Pesa checkout is not ready. The System Administrator must complete Daraja configuration.');
    return res.status(200).json({
      currency: pricing?.currency || 'KES',
      institutionMonthlyPrice: pricing?.institutionMonthlyPrice || null,
      institutionAnnualPrice: pricing?.institutionAnnualPrice || null,
      institutionYearlyPrice: pricing?.institutionAnnualPrice || null,
      institutionLifetimePrice: pricing?.institutionLifetimePrice || null,
      organizationMonthlyPrice: pricing?.organizationMonthlyPrice || null,
      organizationAnnualPrice: pricing?.organizationAnnualPrice || null,
      organizationYearlyPrice: pricing?.organizationAnnualPrice || null,
      organizationLifetimePrice: pricing?.organizationLifetimePrice || null,
      billingPeriod: 'yearly',
      pricesConfigured,
      paymentEnvironment: gateway.environment,
      checkoutAvailable: Boolean(pricing?.isActive && gateway.ready),
      checkoutBlockers,
      donationCheckoutAvailable: gateway.ready,
      checkoutUnavailableReason: !pricing?.isActive
        ? 'Public online purchasing is paused. The System Administrator must activate checkout.'
        : !gateway.ready
        ? 'M-Pesa Daraja checkout is not configured yet.'
        : '',
    });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_PUBLIC_PRICING]');
  }
};

exports.getPricing = async (_req, res) => {
  try {
    const pricing = await PlatformPricing.findOne({ key: 'default' }).lean();
    return res.status(200).json({
      ...(pricing || {
        currency: 'KES',
        institutionMonthlyPrice: null,
        institutionAnnualPrice: null,
        institutionLifetimePrice: null,
        organizationMonthlyPrice: null,
        organizationAnnualPrice: null,
        organizationLifetimePrice: null,
        isActive: false,
      }),
      paymentGateway: mpesaController.getDarajaReadiness(),
    });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_GET_PRICING]');
  }
};

exports.updatePricing = async (req, res) => {
  const {
    institutionMonthlyPrice,
    institutionAnnualPrice,
    institutionLifetimePrice,
    organizationMonthlyPrice,
    organizationAnnualPrice,
    organizationLifetimePrice,
    isActive,
  } = req.body || {};
  const prices = [
    institutionMonthlyPrice,
    institutionAnnualPrice,
    institutionLifetimePrice,
    organizationMonthlyPrice,
    organizationAnnualPrice,
    organizationLifetimePrice,
  ];
  if (
    prices.some((price) => !Number.isSafeInteger(Number(price)) || Number(price) < 1)
    || typeof isActive !== 'boolean'
  ) {
    return res.status(400).json({
      message: 'Set all six monthly, yearly, and lifetime KES prices to positive whole amounts and choose whether sales are active.',
    });
  }

  try {
    const pricing = await PlatformPricing.findOneAndUpdate(
      { key: 'default' },
      {
        $set: {
          currency: 'KES',
          institutionMonthlyPrice: Number(institutionMonthlyPrice),
          institutionAnnualPrice: Number(institutionAnnualPrice),
          institutionLifetimePrice: Number(institutionLifetimePrice),
          organizationMonthlyPrice: Number(organizationMonthlyPrice),
          organizationAnnualPrice: Number(organizationAnnualPrice),
          organizationLifetimePrice: Number(organizationLifetimePrice),
          isActive,
          updatedBy: req.user._id,
        },
        $setOnInsert: { key: 'default' },
      },
      { returnDocument: 'after', upsert: true, runValidators: true }
    ).lean();
    return res.status(200).json({
      ...pricing,
      paymentGateway: mpesaController.getDarajaReadiness(),
    });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_UPDATE_PRICING]');
  }
};

exports.createPublicPurchase = async (req, res) => {
  let purchase;
  try {
    requireDarajaCheckout();
    const tenantType = String(req.body?.tenantType || '');
    const contact = normalizeContact(req.body || {}, tenantType);
    const { amount, currency, billingPeriod } = await getActivePrice(tenantType, req.body?.billingPeriod, true);
    if (amount > MAX_DARAJA_AMOUNT) {
      throw httpError(400, 'This license price exceeds the M-Pesa checkout limit. Contact the System Administrator to arrange a verified bank payment.');
    }

    const existingAccount = await Staff.findOne({ email: contact.adminEmail }).select('_id');
    if (existingAccount) throw httpError(409, 'This administrator email already has an account. Contact the platform administrator.');
    if (tenantType === 'institution') {
      const existingSchool = await School.findOne({ code: contact.schoolCode }).select('_id');
      if (existingSchool) throw httpError(409, 'This institution code is already in use.');
      const pendingCode = await PlatformPurchase.findOne({
        tenantType,
        schoolCode: contact.schoolCode,
        status: { $in: ACTIVE_PURCHASE_STATES },
      }).select('_id');
      if (pendingCode) throw httpError(409, 'A request using this institution code is already in progress.');
    }
    const activePurchase = await PlatformPurchase.findOne({
      adminEmail: contact.adminEmail,
      status: { $in: ACTIVE_PURCHASE_STATES },
    }).select('_id');
    if (activePurchase) throw httpError(409, 'A request for this administrator email is already in progress.');

    const statusToken = crypto.randomBytes(32).toString('hex');
    const callbackToken = crypto.randomBytes(32).toString('hex');
    [purchase] = await PlatformPurchase.create([{
      ...contact,
      amount,
      currency,
      billingPeriod,
      source: 'public',
      paymentMethod: 'mpesa',
      paymentStatus: 'pending',
      status: 'payment_pending',
      callbackTokenHash: hashToken(callbackToken),
      statusTokenHash: hashToken(statusToken),
      statusTokenExpiresAt: new Date(Date.now() + PURCHASE_STATUS_TTL_MS),
    }]);

    try {
      const push = await mpesaController.initiateSubscriptionStkPush({
        phone: purchase.phone,
        amount: purchase.amount,
        purchaseId: purchase._id,
        billingPeriod: purchase.billingPeriod,
        callbackToken,
      });
      purchase.checkoutRequestId = push.checkoutRequestId;
      purchase.merchantRequestId = push.merchantRequestId;
      await purchase.save();
      return res.status(201).json({
        purchaseId: String(purchase._id),
        statusToken,
        amount: purchase.amount,
        currency: purchase.currency,
        message: push.message,
      });
    } catch (gatewayError) {
      purchase.paymentStatus = 'failed';
      purchase.status = 'payment_failed';
      purchase.paymentResultDescription = String(gatewayError.message || 'M-Pesa request failed.').slice(0, 500);
      await purchase.save();
      throw gatewayError;
    }
  } catch (error) {
    return sendError(res, error, '[PLATFORM_PUBLIC_PURCHASE]');
  }
};

exports.createPublicDonation = async (req, res) => {
  let donation;
  try {
    requireDarajaCheckout();
    const amount = Number(req.body?.amount);
    const donorName = String(req.body?.donorName || '').trim();
    const donorEmail = String(req.body?.donorEmail || '').trim().toLowerCase();
    const phone = String(req.body?.phone || '').replace(/[^\d]/g, '');
    if (
      !Number.isSafeInteger(amount)
      || amount < 1
      || amount > MAX_DARAJA_AMOUNT
      || !donorName
      || donorName.length > 120
      || (donorEmail && (!isEmail(donorEmail) || donorEmail.length > 254))
      || !/^254\d{9}$/.test(phone)
    ) {
      throw httpError(400, 'Enter a donor name, valid Kenyan M-Pesa number, optional valid email, and whole-number amount from KES 1 to 150,000.');
    }

    const statusToken = crypto.randomBytes(32).toString('hex');
    const callbackToken = crypto.randomBytes(32).toString('hex');
    [donation] = await PlatformDonation.create([{
      donorName,
      donorEmail,
      phone,
      amount,
      currency: 'KES',
      status: 'payment_pending',
      paymentStatus: 'pending',
      callbackTokenHash: hashToken(callbackToken),
      statusTokenHash: hashToken(statusToken),
      statusTokenExpiresAt: new Date(Date.now() + PURCHASE_STATUS_TTL_MS),
    }]);

    try {
      const push = await mpesaController.initiateDonationStkPush({
        phone,
        amount,
        donationId: donation._id,
        callbackToken,
      });
      donation.checkoutRequestId = push.checkoutRequestId;
      donation.merchantRequestId = push.merchantRequestId;
      await donation.save();
      return res.status(201).json({
        donationId: String(donation._id),
        statusToken,
        amount: donation.amount,
        currency: donation.currency,
        message: push.message,
      });
    } catch (gatewayError) {
      donation.paymentStatus = 'failed';
      donation.status = 'payment_failed';
      donation.paymentResultDescription = String(gatewayError.message || 'M-Pesa request failed.').slice(0, 500);
      await donation.save();
      throw gatewayError;
    }
  } catch (error) {
    return sendError(res, error, '[PLATFORM_PUBLIC_DONATION]');
  }
};

exports.getPublicDonationStatus = async (req, res) => {
  const { id } = req.params;
  const token = String(req.get('X-Donation-Token') || '');
  if (!mongoose.isValidObjectId(id) || !/^[a-f0-9]{64}$/i.test(token)) {
    return res.status(404).json({ message: 'Donation status not found.' });
  }
  try {
    const donation = await PlatformDonation.findOne({
      _id: id,
      statusTokenHash: hashToken(token),
      statusTokenExpiresAt: { $gt: new Date() },
    }).select('status paymentStatus amount amountReceived currency mpesaReceiptNumber paidAt paymentResultDescription');
    if (!donation) return res.status(404).json({ message: 'Donation status not found.' });
    return res.status(200).json({
      status: donation.status,
      paymentStatus: donation.paymentStatus,
      amount: donation.amount,
      amountReceived: donation.amountReceived,
      currency: donation.currency,
      receipt: donation.mpesaReceiptNumber || '',
      paidAt: donation.paidAt,
      message: donation.paymentResultDescription,
    });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_PUBLIC_DONATION_STATUS]');
  }
};

exports.getPublicPurchaseStatus = async (req, res) => {
  const { id } = req.params;
  const token = String(req.get('X-Purchase-Token') || '');
  if (!mongoose.isValidObjectId(id) || !/^[a-f0-9]{64}$/i.test(token)) {
    return res.status(404).json({ message: 'Purchase status not found.' });
  }
  try {
    const purchase = await PlatformPurchase.findOne({
      _id: id,
      statusTokenHash: hashToken(token),
      statusTokenExpiresAt: { $gt: new Date() },
    }).select('status paymentStatus amount currency paidAt mpesaReceiptNumber paymentResultDescription');
    if (!purchase) return res.status(404).json({ message: 'Purchase status not found.' });
    return res.status(200).json({
      status: purchase.status,
      paymentStatus: purchase.paymentStatus,
      amount: purchase.amount,
      currency: purchase.currency,
      paidAt: purchase.paidAt,
      paymentReference: purchase.mpesaReceiptNumber || '',
      message: purchase.paymentResultDescription,
    });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_PUBLIC_PURCHASE_STATUS]');
  }
};

exports.getPurchases = async (req, res) => {
  try {
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const purchases = await PlatformPurchase.find({})
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();
    const total = await PlatformPurchase.countDocuments();
    return res.status(200).json({ purchases: purchases.map(purchaseView), page, limit, total });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_GET_PURCHASES]');
  }
};

exports.createManualPurchase = async (req, res) => {
  try {
    const tenantType = String(req.body?.tenantType || '');
    const contact = normalizeContact(req.body || {}, tenantType);
    const { amount, currency, billingPeriod } = await getActivePrice(tenantType, req.body?.billingPeriod);
    const paymentReference = String(req.body.paymentReference || '').trim();
    if (!paymentReference || paymentReference.length > 120) {
      throw httpError(400, 'Enter the external M-Pesa or bank reference for reconciliation.');
    }
    const existingAccount = await Staff.findOne({ email: contact.adminEmail }).select('_id');
    if (existingAccount) throw httpError(409, 'This administrator email already has an account.');
    if (tenantType === 'institution') {
      const existingSchool = await School.findOne({ code: contact.schoolCode }).select('_id');
      if (existingSchool) throw httpError(409, 'This institution code is already in use.');
      const pendingCode = await PlatformPurchase.findOne({
        tenantType,
        schoolCode: contact.schoolCode,
        status: { $in: ACTIVE_PURCHASE_STATES },
      }).select('_id');
      if (pendingCode) throw httpError(409, 'A request using this institution code is already in progress.');
    }
    const activePurchase = await PlatformPurchase.findOne({
      adminEmail: contact.adminEmail,
      status: { $in: ACTIVE_PURCHASE_STATES },
    }).select('_id');
    if (activePurchase) throw httpError(409, 'A request for this administrator email is already in progress.');

    const purchase = await PlatformPurchase.create({
      ...contact,
      amount,
      amountReceived: null,
      currency,
      billingPeriod,
      source: 'admin',
      paymentMethod: 'manual',
      paymentReference,
      paymentStatus: 'manual_review',
      status: 'awaiting_payment_verification',
      createdBy: req.user._id,
    });
    return res.status(201).json({
      message: 'Payment entry saved. Verify the receipt against the provider statement before approving access.',
      purchase: purchaseView(purchase),
    });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_MANUAL_PURCHASE]');
  }
};

exports.verifyManualPayment = async (req, res) => {
  const { id } = req.params;
  const paymentReference = String(req.body?.paymentReference || '').trim();
  const verifiedAmount = Number(req.body?.verifiedAmount);
  if (
    !mongoose.isValidObjectId(id)
    || !paymentReference
    || paymentReference.length > 120
    || !Number.isSafeInteger(verifiedAmount)
    || req.body?.providerStatementChecked !== true
  ) {
    return res.status(400).json({ message: 'Confirm provider-statement review and submit the verified amount and receipt.' });
  }
  try {
    const purchase = await withMongoTransaction(async (session) => {
      const record = await PlatformPurchase.findOne({
        _id: id,
        status: { $in: ['awaiting_payment_verification', 'payment_review'] },
        paymentStatus: { $in: ['manual_review', 'review', 'success'] },
      }).session(session);
      if (!record) throw httpError(409, 'This purchase is no longer waiting for payment verification.');
      if (
        verifiedAmount !== record.amount
        || (record.mpesaReceiptNumber && paymentReference !== record.mpesaReceiptNumber)
      ) {
        throw httpError(400, 'Confirm the exact license amount and recorded provider receipt before verification.');
      }

      const existingReference = await PlatformTransaction.findOne({
        providerReference: paymentReference,
      }).session(session);
      if (existingReference) throw httpError(409, 'This payment reference has already been recorded.');

      record.paymentReference = paymentReference;
      record.amountReceived = record.amount;
      record.paymentStatus = 'manual_verified';
      record.status = 'pending_approval';
      record.paidAt = new Date();
      record.paymentVerifiedBy = req.user._id;
      record.paymentVerifiedAt = record.paidAt;
      await record.save({ session });
      await creditSubscriptionPayment({
        purchase: record,
        providerReference: paymentReference,
        createdBy: req.user._id,
        occurredAt: record.paidAt,
        session,
      });
      return record;
    });
    return res.status(200).json({
      message: 'Payment verified and added to the platform ledger. Review the purchase before approving access.',
      purchase: purchaseView(purchase),
    });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_VERIFY_MANUAL_PAYMENT]');
  }
};

exports.approvePurchase = async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: 'Purchase ID is invalid.' });

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const invitationExpiresAt = new Date(Date.now() + INVITATION_TTL_MS);
  let approved;
  try {
    approved = await withMongoTransaction(async (session) => {
      const purchase = await PlatformPurchase.findOne({
        _id: id,
        status: 'pending_approval',
        paymentStatus: { $in: ['success', 'manual_verified'] },
      }).session(session);
      if (!purchase || purchase.amountReceived !== purchase.amount) {
        throw httpError(409, 'Only fully paid, verified purchases can be approved.');
      }

      if (await Staff.findOne({ email: purchase.adminEmail }).session(session).select('_id')) {
        throw httpError(409, 'An account already uses this administrator email.');
      }
      if (
        purchase.tenantType === 'institution'
        && await School.findOne({ code: purchase.schoolCode }).session(session).select('_id')
      ) {
        throw httpError(409, 'An institution already uses this code.');
      }

      let school = null;
      let organizationAdmin = null;
      let schoolAdmin = null;
      if (purchase.tenantType === 'organization') {
        [organizationAdmin] = await Staff.create([{
          name: purchase.adminName,
          email: purchase.adminEmail,
          password: null,
          role: 'org-admin',
          orgName: purchase.organizationName,
          orgAddress: purchase.organizationAddress,
          isActive: false,
          isVerified: false,
          authMethods: ['password'],
          invitationTokenHash: tokenHash,
          invitationExpiresAt,
        }], { session });
      } else {
        [school] = await School.create([{
          name: purchase.schoolName,
          code: purchase.schoolCode,
          address: purchase.schoolAddress,
          orgId: null,
        }], { session });
        [schoolAdmin] = await Staff.create([{
          name: purchase.adminName,
          email: purchase.adminEmail,
          password: null,
          role: 'sch-admin',
          schoolId: school._id,
          isActive: false,
          isVerified: false,
          authMethods: ['password'],
          invitationTokenHash: tokenHash,
          invitationExpiresAt,
        }], { session });
      }

      const licenseStartedAt = new Date();
      const billingPeriod = normalizeBillingPeriod(purchase.billingPeriod);
      const licenseExpiresAt = expiryForPeriod(licenseStartedAt, billingPeriod);
      const licenseTenantType = purchase.tenantType;
      const licenseTenantId = school?._id || organizationAdmin?._id;
      const license = await PlatformLicense.findOneAndUpdate(
        { tenantType: licenseTenantType, tenantId: licenseTenantId },
        {
          $set: {
            status: 'active',
            billingPeriod,
            currency: purchase.currency,
            startsAt: licenseStartedAt,
            expiresAt: licenseExpiresAt,
            isComplimentary: false,
            frozenAt: null,
            frozenBy: null,
            freezeReason: '',
            lastPaymentAt: purchase.paidAt || licenseStartedAt,
            lastPaymentReference: purchase.mpesaReceiptNumber || purchase.paymentReference,
            lastPaymentAmount: purchase.amountReceived,
            updatedBy: req.user._id,
          },
          $setOnInsert: { createdBy: req.user._id },
        },
        { returnDocument: 'after', upsert: true, runValidators: true, session }
      );
      purchase.status = 'approved';
      purchase.approvedBy = req.user._id;
      purchase.approvedAt = new Date();
      purchase.licenseExpiresAt = licenseExpiresAt;
      purchase.licenseId = license._id;
      purchase.organizationAdminId = organizationAdmin?._id || null;
      purchase.schoolId = school?._id || null;
      purchase.schoolAdminId = schoolAdmin?._id || null;
      purchase.credentialEmailStatus = 'not_sent';
      await purchase.save({ session });
      return {
        purchase,
        invitee: {
          name: purchase.adminName,
          email: purchase.adminEmail,
          workspaceName: purchase.tenantType === 'institution'
            ? purchase.schoolName
            : purchase.organizationName,
        },
      };
    });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_APPROVE_PURCHASE]');
  }

  let emailSent = true;
  try {
    await sendInvitation({ ...approved.invitee, token: rawToken });
  } catch (error) {
    emailSent = false;
    console.error('[PLATFORM_INVITATION_EMAIL]', error.message);
  }
  await PlatformPurchase.updateOne(
    { _id: approved.purchase._id },
    { $set: { credentialEmailStatus: emailSent ? 'sent' : 'failed' } }
  );
  return res.status(200).json({
    message: emailSent
      ? 'Purchase approved. A one-time password setup link was emailed to the administrator.'
      : 'Purchase approved, but the invitation email failed. Use Resend invitation after checking mail configuration.',
    credentialEmailSent: emailSent,
    purchase: purchaseView({
      ...approved.purchase.toObject(),
      credentialEmailStatus: emailSent ? 'sent' : 'failed',
    }),
  });
};

exports.resendInvitation = async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: 'Purchase ID is invalid.' });
  try {
    const purchase = await PlatformPurchase.findOne({ _id: id, status: 'approved' });
    if (!purchase) return res.status(404).json({ message: 'Approved purchase not found.' });
    const adminId = purchase.organizationAdminId || purchase.schoolAdminId;
    const rawToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
    const admin = await Staff.findOneAndUpdate(
      { _id: adminId, isActive: false },
      { $set: { invitationTokenHash: hashToken(rawToken), invitationExpiresAt: expiresAt } },
      { returnDocument: 'after' }
    ).select('name email');
    if (!admin) return res.status(409).json({ message: 'The administrator has already activated this account.' });

    let emailSent = true;
    try {
      await sendInvitation({
        name: admin.name,
        email: admin.email,
        token: rawToken,
        workspaceName: purchase.tenantType === 'institution' ? purchase.schoolName : purchase.organizationName,
      });
    } catch (error) {
      emailSent = false;
      console.error('[PLATFORM_RESEND_INVITATION_EMAIL]', error.message);
    }
    await PlatformPurchase.updateOne(
      { _id: purchase._id },
      { $set: { credentialEmailStatus: emailSent ? 'sent' : 'failed' } }
    );
    if (!emailSent) return res.status(502).json({ message: 'Could not deliver the invitation email. Check mail configuration and retry.' });
    return res.status(200).json({ message: 'A new one-time password setup link was sent.' });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_RESEND_INVITATION]');
  }
};

exports.getFinanceOverview = async (_req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(_req.query?.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(_req.query?.limit, 10) || 50));
    const donationReviewPage = Math.max(1, Number.parseInt(_req.query?.donationReviewPage, 10) || 1);
    const donationReviewLimit = 25;
    const [account, transactions, transactionCount, openWithdrawals, pendingPayments, reviewDonations, donationReviewCount] = await Promise.all([
      PlatformFinanceAccount.findById('primary').lean(),
      PlatformTransaction.find({}).sort({ occurredAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      PlatformTransaction.countDocuments(),
      PlatformWithdrawal.find({ status: 'requested' }).sort({ createdAt: 1 }).lean(),
      PlatformPurchase.aggregate([
        { $match: { status: { $in: ['payment_pending', 'payment_review', 'awaiting_payment_verification'] } } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            amount: { $sum: '$amount' },
          },
        },
      ]),
      PlatformDonation.find({ status: 'payment_review' })
        .select('donorName donorEmail phone amount amountReceived mpesaReceiptNumber paymentResultDescription createdAt')
        .sort({ createdAt: -1 })
        .skip((donationReviewPage - 1) * donationReviewLimit)
        .limit(donationReviewLimit)
        .lean(),
      PlatformDonation.countDocuments({ status: 'payment_review' }),
    ]);
    return res.status(200).json({
      currency: account?.currency || 'KES',
      totalReceived: account?.totalReceived || 0,
      totalWithdrawn: account?.totalWithdrawn || 0,
      availableBalance: account?.availableBalance || 0,
      reservedBalance: account?.reservedBalance || 0,
      pendingPaymentCount: pendingPayments[0]?.count || 0,
      pendingPaymentAmount: pendingPayments[0]?.amount || 0,
      transactionPage: page,
      transactionLimit: limit,
      transactionCount,
      donationReviewPage,
      donationReviewLimit,
      donationReviewCount,
      donationsRequiringReview: reviewDonations,
      transactions,
      openWithdrawals: openWithdrawals.map((withdrawal) => ({
        ...withdrawal,
        payoutDestination: withdrawal.payoutDestination,
      })),
    });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_FINANCE_OVERVIEW]');
  }
};

exports.getTenantLicenses = async (_req, res) => {
  try {
    const [pricing, licenses, schools, organizations] = await Promise.all([
      PlatformPricing.findOne({ key: 'default' }).select(
        'institutionMonthlyPrice institutionAnnualPrice institutionLifetimePrice organizationMonthlyPrice organizationAnnualPrice organizationLifetimePrice'
      ).lean(),
      PlatformLicense.find({}).sort({ expiresAt: 1 }).lean(),
      School.find({ orgId: null }).select('_id name code orgId').sort({ name: 1 }).lean(),
      Staff.find({ role: 'org-admin' }).select('_id name email orgName').sort({ orgName: 1, name: 1 }).lean(),
    ]);

    const schoolIds = schools.map((school) => school._id);
    const schoolAdmins = schoolIds.length
      ? await Staff.find({ role: 'sch-admin', schoolId: { $in: schoolIds } })
        .select('name email schoolId')
        .sort({ createdAt: 1 })
        .lean()
      : [];
    const schoolAdminById = new Map(
      schoolAdmins.map((admin) => [String(admin.schoolId), admin])
    );
    const licenseByTenant = new Map(
      licenses.map((license) => [`${license.tenantType}:${license.tenantId}`, license])
    );
    const serialize = (tenantType, tenantId, tenantName, tenantCode, admin, license) => ({
      id: license?._id ? String(license._id) : null,
      tenantType,
      tenantId: String(tenantId),
      tenantName,
      tenantCode: tenantCode || '',
      adminName: admin?.name || '',
      adminEmail: admin?.email || '',
      status: license?.status || 'active',
      billingPeriod: license?.billingPeriod || 'lifetime',
      startsAt: license?.startsAt || null,
      expiresAt: license?.expiresAt || null,
      isComplimentary: license?.isComplimentary ?? true,
      freezeReason: license?.freezeReason || '',
      lastPaymentAt: license?.lastPaymentAt || null,
      lastPaymentReference: license?.lastPaymentReference || '',
      lastPaymentAmount: license?.lastPaymentAmount || 0,
      isExpired: Boolean(license?.expiresAt && new Date(license.expiresAt) <= new Date()),
    });

    const result = [
      ...schools.map((school) => {
        const admin = schoolAdminById.get(String(school._id));
        return serialize(
          'institution',
          school._id,
          school.name,
          school.code,
          admin,
          licenseByTenant.get(`institution:${school._id}`)
        );
      }),
      ...organizations.map((organization) => serialize(
        'organization',
        organization._id,
        organization.orgName || organization.name,
        '',
        organization,
        licenseByTenant.get(`organization:${organization._id}`)
      )),
    ];
    result.sort((left, right) => (
      (left.expiresAt ? new Date(left.expiresAt).getTime() : Number.MAX_SAFE_INTEGER)
      - (right.expiresAt ? new Date(right.expiresAt).getTime() : Number.MAX_SAFE_INTEGER)
    ));
    return res.status(200).json({ licenses: result, pricing });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_TENANT_LICENSES]');
  }
};

exports.freezeTenant = async (req, res) => {
  const tenantType = String(req.params.tenantType || '');
  const tenantId = String(req.params.tenantId || '');
  const reason = String(req.body?.reason || '').trim();
  if (
    !['institution', 'organization'].includes(tenantType)
    || !mongoose.isValidObjectId(tenantId)
    || !reason
    || reason.length > 500
  ) {
    return res.status(400).json({ message: 'A valid tenant and freeze reason are required.' });
  }

  try {
    const tenant = tenantType === 'institution'
      ? await School.findOne({ _id: tenantId, orgId: null }).select('_id')
      : await Staff.findOne({ _id: tenantId, role: 'org-admin' }).select('_id');
    if (!tenant) return res.status(404).json({ message: 'Independent institution or organization not found.' });

    const license = await PlatformLicense.findOneAndUpdate(
      { tenantType, tenantId },
      {
        $set: {
          status: 'frozen',
          frozenAt: new Date(),
          frozenBy: req.user._id,
          freezeReason: reason,
          updatedBy: req.user._id,
        },
        $setOnInsert: {
          billingPeriod: 'lifetime',
          startsAt: new Date(),
          isComplimentary: true,
          createdBy: req.user._id,
        },
      },
      { returnDocument: 'after', upsert: true, runValidators: true }
    );
    invalidateTenantAccessCache(tenantType, tenantId);
    return res.status(200).json({
      message: 'Tenant access frozen. Existing records and uploaded data have been preserved.',
      license,
    });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_FREEZE_TENANT]');
  }
};

exports.renewTenantLicense = async (req, res) => {
  const tenantType = String(req.params.tenantType || '');
  const tenantId = String(req.params.tenantId || '');
  const providerReference = String(req.body?.providerReference || '').trim();
  const billingPeriod = String(req.body?.billingPeriod || '');
  const amount = Number(req.body?.amount);
  if (
    !['institution', 'organization'].includes(tenantType)
    || !mongoose.isValidObjectId(tenantId)
    || !providerReference
    || providerReference.length > 120
    || !Number.isSafeInteger(amount)
    || amount < 1
    || req.body?.providerStatementChecked !== true
  ) {
    return res.status(400).json({ message: 'Enter a valid plan, payment reference, amount, and confirm payment reconciliation.' });
  }

  try {
    const period = normalizeBillingPeriod(billingPeriod);
    const pricing = await PlatformPricing.findOne({ key: 'default' }).lean();
    const expectedAmount = pricing?.[priceField(tenantType, period)];
    if (!Number.isSafeInteger(expectedAmount) || expectedAmount !== amount) {
      return res.status(400).json({ message: 'The verified amount must exactly match the current price for this license plan.' });
    }

    let tenant;
    let tenantName;
    let adminEmail = '';
    if (tenantType === 'institution') {
      tenant = await School.findOne({ _id: tenantId, orgId: null }).select('_id name code');
      if (tenant) {
        tenantName = tenant.name;
        const admin = await Staff.findOne({ role: 'sch-admin', schoolId: tenantId }).select('email').sort({ createdAt: 1 }).lean();
        adminEmail = admin?.email || '';
      }
    } else {
      tenant = await Staff.findOne({ _id: tenantId, role: 'org-admin' }).select('_id name orgName email');
      if (tenant) {
        tenantName = tenant.orgName || tenant.name;
        adminEmail = tenant.email;
      }
    }
    if (!tenant) return res.status(404).json({ message: 'Independent institution or organization not found.' });

    const result = await withMongoTransaction(async (session) => {
      const existingReference = await PlatformTransaction.findOne({ providerReference }).session(session);
      if (existingReference) throw httpError(409, 'This payment reference has already been recorded.');

      const now = new Date();
      let license = await PlatformLicense.findOne({ tenantType, tenantId }).session(session);
      if (license?.billingPeriod === 'lifetime' && license.status === 'active' && !license.isComplimentary) {
        throw httpError(409, 'This tenant already has an active lifetime license.');
      }
      const startsAt = license?.status === 'active'
        && license.expiresAt
        && new Date(license.expiresAt) > now
        ? new Date(license.expiresAt)
        : now;
      const expiresAt = expiryForPeriod(startsAt, period);
      if (!license) {
        license = new PlatformLicense({ tenantType, tenantId });
      }
      license.status = 'active';
      license.billingPeriod = period;
      license.currency = 'KES';
      license.startsAt = startsAt;
      license.expiresAt = expiresAt;
      license.isComplimentary = false;
      license.frozenAt = null;
      license.frozenBy = null;
      license.freezeReason = '';
      license.lastPaymentAt = now;
      license.lastPaymentReference = providerReference;
      license.lastPaymentAmount = amount;
      license.updatedBy = req.user._id;
      if (!license.createdBy) license.createdBy = req.user._id;
      await license.save({ session });

      const [transaction] = await PlatformTransaction.create([{
        idempotencyKey: `license-payment:${hashToken(providerReference)}`,
        direction: 'credit',
        category: 'subscription_payment',
        amount,
        currency: 'KES',
        reference: providerReference,
        providerReference,
        counterpartyName: tenantName,
        counterpartyEmail: adminEmail,
        description: `Verified ${period} license payment`,
        licenseId: license._id,
        tenantType,
        tenantId,
        createdBy: req.user._id,
        occurredAt: now,
      }], { session });
      await PlatformFinanceAccount.updateOne(
        { _id: 'primary' },
        {
          $setOnInsert: { currency: 'KES' },
          $inc: { availableBalance: amount, totalReceived: amount },
        },
        { upsert: true, session }
      );
      return { license, transaction };
    });

    invalidateTenantAccessCache(tenantType, tenantId);
    return res.status(200).json({
      message: 'Payment reconciled. Tenant access is active and its license period has started or been extended.',
      license: result.license,
      transaction: result.transaction,
    });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_RENEW_TENANT_LICENSE]');
  }
};

exports.recordDonation = async (req, res) => {
  const amount = Number(req.body?.amount);
  const donorName = String(req.body?.donorName || '').trim();
  const donorEmail = String(req.body?.donorEmail || '').trim().toLowerCase();
  const providerReference = String(req.body?.providerReference || '').trim();
  const description = String(req.body?.description || '').trim();
  if (
    !Number.isSafeInteger(amount)
    || amount < 1
    || !donorName
    || donorName.length > 120
    || (donorEmail && (!isEmail(donorEmail) || donorEmail.length > 254))
    || providerReference.length < 3
    || providerReference.length > 120
    || !description
    || description.length > 300
    || req.body?.providerStatementChecked !== true
  ) {
    return res.status(400).json({
      message: 'Enter valid donation details and confirm that the receipt or cash record was reconciled.',
    });
  }

  try {
    const transaction = await withMongoTransaction(async (session) => {
      const existingReference = await PlatformTransaction.findOne({
        providerReference,
      }).session(session);
      if (existingReference) throw httpError(409, 'This payment reference has already been recorded.');

      await PlatformFinanceAccount.updateOne(
        { _id: 'primary' },
        { $setOnInsert: { currency: 'KES' } },
        { upsert: true, session }
      );
      await PlatformFinanceAccount.updateOne(
        { _id: 'primary' },
        { $inc: { availableBalance: amount, totalReceived: amount } },
        { session }
      );

      const [created] = await PlatformTransaction.create([{
        idempotencyKey: `donation:${hashToken(providerReference)}`,
        direction: 'credit',
        category: 'donation',
        amount,
        currency: 'KES',
        reference: providerReference,
        providerReference,
        counterpartyName: donorName,
        counterpartyEmail: donorEmail,
        description,
        createdBy: req.user._id,
        occurredAt: new Date(),
      }], { session });
      return created;
    });
    return res.status(201).json({
      message: 'Donation reconciled and added to the platform ledger.',
      transaction,
    });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_RECORD_DONATION]');
  }
};

exports.reconcileDonation = async (req, res) => {
  const { id } = req.params;
  const providerReference = String(req.body?.providerReference || '').trim();
  const amount = Number(req.body?.verifiedAmount);
  if (
    !mongoose.isValidObjectId(id)
    || providerReference.length < 3
    || providerReference.length > 120
    || !Number.isSafeInteger(amount)
    || amount < 1
    || amount > MAX_DARAJA_AMOUNT
    || req.body?.providerStatementChecked !== true
  ) {
    return res.status(400).json({ message: 'Enter the confirmed amount and receipt, and attest that the provider statement was checked.' });
  }

  try {
    const donation = await withMongoTransaction(async (session) => {
      const record = await PlatformDonation.findOne({
        _id: id,
        status: 'payment_review',
        paymentStatus: 'review',
      }).session(session);
      if (!record) throw httpError(409, 'This donation is no longer waiting for reconciliation.');
      const existingReference = await PlatformTransaction.findOne({
        providerReference,
      }).session(session);
      if (existingReference) throw httpError(409, 'This payment reference has already been recorded.');

      record.status = 'confirmed';
      record.paymentStatus = 'success';
      record.amountReceived = amount;
      record.mpesaReceiptNumber = providerReference;
      record.paymentResultDescription = 'Manually reconciled against the provider statement.';
      record.paidAt = new Date();
      await record.save({ session });
      await creditPlatformDonation({
        donation: record,
        providerReference,
        createdBy: req.user._id,
        occurredAt: record.paidAt,
        session,
      });
      return record;
    });
    return res.status(200).json({
      message: 'Donation reconciled and credited to the platform ledger.',
      donation: {
        id: String(donation._id),
        status: donation.status,
        amountReceived: donation.amountReceived,
        receipt: donation.mpesaReceiptNumber,
      },
    });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_RECONCILE_DONATION]');
  }
};

exports.requestWithdrawal = async (req, res) => {
  const amount = Number(req.body?.amount);
  const payeeName = String(req.body?.payeeName || '').trim();
  const payoutMethod = String(req.body?.payoutMethod || '');
  const payoutDestination = String(req.body?.payoutDestination || '').trim();
  const reason = String(req.body?.reason || '').trim();
  if (
    !Number.isSafeInteger(amount)
    || amount < 1
    || !payeeName
    || payeeName.length > 120
    || !['mpesa', 'bank'].includes(payoutMethod)
    || !payoutDestination
    || payoutDestination.length > 120
    || (payoutMethod === 'mpesa' && !/^254\d{9}$/.test(payoutDestination))
    || !reason
    || reason.length > 500
  ) {
    return res.status(400).json({ message: 'Enter a valid amount, payee, payout destination, and withdrawal reason.' });
  }

  try {
    const withdrawal = await withMongoTransaction(async (session) => {
      await PlatformFinanceAccount.updateOne(
        { _id: 'primary' },
        { $setOnInsert: { currency: 'KES' } },
        { upsert: true, session }
      );
      const reservation = await PlatformFinanceAccount.updateOne(
        { _id: 'primary', availableBalance: { $gte: amount } },
        { $inc: { availableBalance: -amount, reservedBalance: amount } },
        { session }
      );
      if (reservation.modifiedCount !== 1) {
        throw httpError(409, 'The requested amount exceeds the available platform balance.');
      }
      const [created] = await PlatformWithdrawal.create([{
        amount,
        currency: 'KES',
        payeeName,
        payoutMethod,
        payoutDestination,
        reason,
        requestedBy: req.user._id,
      }], { session });
      return created;
    });
    return res.status(201).json({ message: 'Withdrawal request recorded and funds reserved for reconciliation.', withdrawal });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_WITHDRAWAL_REQUEST]');
  }
};

exports.markWithdrawalPaid = async (req, res) => {
  const { id } = req.params;
  const payoutReference = String(req.body?.payoutReference || '').trim();
  if (!mongoose.isValidObjectId(id) || payoutReference.length < 3 || payoutReference.length > 120) {
    return res.status(400).json({ message: 'Enter a valid withdrawal and external payout reference.' });
  }
  try {
    const withdrawal = await withMongoTransaction(async (session) => {
      const record = await PlatformWithdrawal.findOne({
        _id: id,
        status: 'requested',
      }).session(session);
      if (!record) throw httpError(409, 'This withdrawal is no longer awaiting payout.');

      record.status = 'paid';
      record.paidBy = req.user._id;
      record.paidAt = new Date();
      record.payoutReference = payoutReference;
      await record.save({ session });

      const accountUpdate = await PlatformFinanceAccount.updateOne(
        { _id: 'primary', reservedBalance: { $gte: record.amount } },
        { $inc: { reservedBalance: -record.amount, totalWithdrawn: record.amount } },
        { session }
      );
      if (accountUpdate.modifiedCount !== 1) {
        throw httpError(409, 'The reserved balance does not match this withdrawal. No payout was recorded.');
      }
      await PlatformTransaction.create([{
        idempotencyKey: `withdrawal:${record._id}`,
        direction: 'debit',
        category: 'withdrawal',
        amount: record.amount,
        currency: record.currency,
        reference: payoutReference,
        counterpartyName: record.payeeName,
        description: record.reason,
        withdrawalId: record._id,
        createdBy: req.user._id,
        occurredAt: record.paidAt,
      }], { session });
      return record;
    });
    return res.status(200).json({ message: 'External payout recorded in the platform ledger.', withdrawal });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_WITHDRAWAL_PAID]');
  }
};

exports.rejectWithdrawal = async (req, res) => {
  const { id } = req.params;
  const rejectionReason = String(req.body?.reason || '').trim();
  if (!mongoose.isValidObjectId(id) || !rejectionReason || rejectionReason.length > 500) {
    return res.status(400).json({ message: 'A valid withdrawal and rejection reason are required.' });
  }
  try {
    const withdrawal = await withMongoTransaction(async (session) => {
      const record = await PlatformWithdrawal.findOne({
        _id: id,
        status: 'requested',
      }).session(session);
      if (!record) throw httpError(409, 'This withdrawal is no longer awaiting review.');

      record.status = 'rejected';
      record.rejectedBy = req.user._id;
      record.rejectedAt = new Date();
      record.rejectionReason = rejectionReason;
      await record.save({ session });
      const accountUpdate = await PlatformFinanceAccount.updateOne(
        { _id: 'primary', reservedBalance: { $gte: record.amount } },
        { $inc: { availableBalance: record.amount, reservedBalance: -record.amount } },
        { session }
      );
      if (accountUpdate.modifiedCount !== 1) {
        throw httpError(409, 'The reserved balance does not match this withdrawal. No funds were released.');
      }
      return record;
    });
    return res.status(200).json({ message: 'Withdrawal rejected and reserved funds released.', withdrawal });
  } catch (error) {
    return sendError(res, error, '[PLATFORM_WITHDRAWAL_REJECT]');
  }
};
