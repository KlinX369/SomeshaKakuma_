const axios = require('axios');
const crypto = require('crypto');
const net = require('net');
const mongoose = require('mongoose');
const Payment = require('../models/Payment');
const Transaction = require('../models/Transaction');
const Staff = require('../models/Schema');
const PlatformPurchase = require('../models/PlatformPurchase');
const PlatformDonation = require('../models/PlatformDonation');
const PlatformTransaction = require('../models/PlatformTransaction');
const { creditSubscriptionPayment, creditPlatformDonation } = require('../services/platformFinanceService');
const { processCourseCertificateCallback } = require('../services/platformCoursePaymentService');

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
const MPESA_ENVIRONMENTS = ['sandbox', 'production'];

function getMpesaEnvironment() {
  return String(process.env.MPESA_ENV || 'sandbox').trim().toLowerCase();
}

function getDarajaReadiness() {
  const environment = getMpesaEnvironment();
  const missingSettings = [
    !String(process.env.MPESA_CONSUMER_KEY || '').trim() && 'MPESA_CONSUMER_KEY',
    !String(process.env.MPESA_CONSUMER_SECRET || '').trim() && 'MPESA_CONSUMER_SECRET',
    !String(process.env.MPESA_SHORTCODE || '').trim() && 'MPESA_SHORTCODE',
    !String(process.env.MPESA_PASSKEY || '').trim() && 'MPESA_PASSKEY',
    !isCallbackUrlConfigured() && 'MPESA_CALLBACK_URL (public HTTPS /api/mpesa/callback)',
    !MPESA_ENVIRONMENTS.includes(environment) && 'MPESA_ENV (sandbox or production)',
  ].filter(Boolean);

  return {
    ready: missingSettings.length === 0,
    environment: MPESA_ENVIRONMENTS.includes(environment) ? environment : 'invalid',
    missingSettings,
  };
}

function darajaBaseUrl() {
  return getMpesaEnvironment() === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';
}

function providerRequestError(operation, error) {
  const status = Number(error.response?.status);
  const timedOut = error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT';
  const message = timedOut
    ? `M-Pesa Daraja ${operation} timed out. Check backend network access and try again.`
    : status && operation === 'OAuth token request'
      ? `M-Pesa Daraja ${operation} failed with HTTP ${status}. Check the Daraja app credentials and environment.`
      : status
        ? `M-Pesa Daraja ${operation} failed with HTTP ${status}. Check the shortcode, passkey, phone, amount, and callback configuration.`
        : `M-Pesa Daraja ${operation} could not be reached. Check backend network access and try again.`;
  console.error(`[MPESA ${operation.toUpperCase()} ERROR]`, {
    status: status || null,
    code: error.code || '',
  });
  const wrapped = new Error(message, { cause: error });
  wrapped.statusCode = status ? 502 : 503;
  return wrapped;
}

const getTimestamp = () => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}${values.month}${values.day}${values.hour}${values.minute}${values.second}`;
};

const getToken = async () => {
  const key = String(process.env.MPESA_CONSUMER_KEY || '').trim();
  const secret = String(process.env.MPESA_CONSUMER_SECRET || '').trim();
  if (!key || !secret) {
    const error = new Error('M-Pesa Daraja consumer credentials are not configured.');
    error.statusCode = 503;
    throw error;
  }
  const auth = Buffer.from(`${key}:${secret}`).toString('base64');
  let res;
  try {
    res = await axios.get(
      `${darajaBaseUrl()}/oauth/v1/generate?grant_type=client_credentials`,
      { headers: { Authorization: `Basic ${auth}` }, timeout: 15000 }
    );
  } catch (error) {
    throw providerRequestError('OAuth token request', error);
  }
  if (typeof res.data?.access_token !== 'string' || !res.data.access_token) {
    const error = new Error('M-Pesa Daraja did not return an access token. Verify the app credentials and environment.');
    error.statusCode = 502;
    throw error;
  }
  return res.data.access_token;
};

function getCallbackUrl() {
  const configuredUrl = String(process.env.MPESA_CALLBACK_URL || '').trim();
  if (configuredUrl) return new URL(configuredUrl);
  const backend = new URL(String(process.env.BACKEND_URL || ''));
  const basePath = backend.pathname.replace(/\/+$/, '');
  backend.pathname = basePath.endsWith('/api')
    ? `${basePath}/mpesa/callback`
    : `${basePath}/api/mpesa/callback`;
  backend.search = '';
  backend.hash = '';
  return backend;
}

function isCallbackUrlConfigured() {
  try {
    const callback = getCallbackUrl();
    const hostname = callback.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    return callback.protocol === 'https:'
      && callback.pathname.replace(/\/+$/, '') === '/api/mpesa/callback'
      && net.isIP(hostname) === 0
      && hostname !== 'localhost'
      && !hostname.endsWith('.localhost');
  } catch (_error) {
    return false;
  }
}

exports.getDarajaReadiness = getDarajaReadiness;
exports.isDarajaConfigured = () => getDarajaReadiness().ready;

async function initiateStkPush({ phone, amount, accountReference, description, callbackToken, callbackType }) {
  const readiness = getDarajaReadiness();
  if (!readiness.ready) {
    const error = new Error(`M-Pesa checkout is not configured. Missing or invalid settings: ${readiness.missingSettings.join(', ')}.`);
    error.statusCode = 503;
    throw error;
  }
  if (!/^[a-f0-9]{64}$/i.test(String(callbackToken || ''))) {
    const error = new Error('A valid payment callback token is required.');
    error.statusCode = 400;
    throw error;
  }
  const token = await getToken();
  if (!token) {
    const error = new Error('Unable to obtain an M-Pesa Daraja access token.');
    error.statusCode = 503;
    throw error;
  }

  const shortcode = String(process.env.MPESA_SHORTCODE || '').trim();
  const passkey = String(process.env.MPESA_PASSKEY || '').trim();
  const timestamp = getTimestamp();
  const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');
  const callback = getCallbackUrl();
  callback.searchParams.set('callbackToken', callbackToken);
  if (callbackType) callback.searchParams.set('paymentType', callbackType);
  let response;
  try {
    response = await axios.post(
      `${darajaBaseUrl()}/mpesa/stkpush/v1/processrequest`,
      {
        BusinessShortCode: shortcode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: 'CustomerPayBillOnline',
        Amount: amount,
        PartyA: phone,
        PartyB: shortcode,
        PhoneNumber: phone,
        CallBackURL: callback.toString(),
        AccountReference: accountReference,
        TransactionDesc: String(description).slice(0, 100),
      },
      { headers: { Authorization: `Bearer ${token}` }, timeout: 20000 }
    );
  } catch (error) {
    throw providerRequestError('STK Push request', error);
  }
  const data = response.data || {};
  if (String(data.ResponseCode) !== '0' || !data.CheckoutRequestID) {
    const error = new Error(data.ResponseDescription || 'M-Pesa did not accept the payment request.');
    error.statusCode = 502;
    throw error;
  }
  return {
    checkoutRequestId: data.CheckoutRequestID,
    merchantRequestId: data.MerchantRequestID || '',
    message: data.CustomerMessage || 'STK push sent. Check your phone.',
  };
}

exports.initiateSubscriptionStkPush = ({ phone, amount, purchaseId, billingPeriod, callbackToken }) => (
  initiateStkPush({
    phone,
    amount,
    callbackToken,
    accountReference: `SK-${String(purchaseId).slice(-8)}`,
    description: `SomeshaKakuma ${billingPeriod === 'annual' ? 'yearly' : billingPeriod || 'yearly'} license`,
  })
);

exports.initiateDonationStkPush = ({ phone, amount, donationId, callbackToken }) => (
  initiateStkPush({
    phone,
    amount,
    callbackToken,
    accountReference: `SKD-${String(donationId).slice(-8)}`,
    description: 'SomeshaKakuma donation',
  })
);

exports.initiateStudentFeeStkPush = ({ phone, amount, studentId, callbackToken }) => (
  initiateStkPush({
    phone,
    amount,
    callbackToken,
    accountReference: `SK-${String(studentId).slice(-8)}`,
    description: 'SomeshaKakuma school fees',
  })
);

exports.initiateCourseCertificateStkPush = ({ phone, amount, courseId, callbackToken }) => (
  initiateStkPush({
    phone,
    amount,
    callbackToken,
    callbackType: 'course_certificate',
    accountReference: `SKC${String(courseId).slice(-9)}`,
    description: 'Course certificate fee',
  })
);

/* =========================================================
   NEW: Bridge a successful Payment into a Transaction so
   finance reports reflect real M-Pesa payments.
   Idempotent on receiptNo. Uses dynamic require for
   FeeStructure so this file works even if the FeeStructure
   model has not been created yet.
   ========================================================= */
async function bridgePaymentToTransaction(payment) {
  if (!payment || payment.status !== 'success') return null;
  const receiptNo = `MP-${payment.mpesaReceiptNumber || payment._id}`;

  // Best-effort fee snapshot enrichment (skip if FeeStructure absent)
  try {
    const hasSnapshot = payment.feeSnapshot && payment.feeSnapshot.academicYear;
    if (!hasSnapshot) {
      const FeeStructure = require('../models/FeeStructure');
      const student = await Staff.findById(payment.studentId).select('classId streamId').lean();
      if (student && student.classId) {
        const structure = await FeeStructure.findOne({
          schoolId: payment.schoolId,
          classId: student.classId,
          isActive: true,
        }).sort({ activatedAt: -1 }).lean();
        if (structure) {
          payment.feeSnapshot = {
            academicYear: structure.academicYear || '',
            term: structure.term || '',
            expectedTotal: structure.totalAmount || 0,
            paidBeforeThisPayment: (payment.feeSnapshot && payment.feeSnapshot.paidBeforeThisPayment) || 0,
          };
          await payment.save().catch(() => {});
        }
      }
    }
  } catch (_) {
    /* FeeStructure may not exist yet — enrich later, not critical */
  }

  try {
    return await Transaction.findOneAndUpdate(
      { receiptNo },
      {
        $setOnInsert: {
          schoolId: payment.schoolId,
          studentId: payment.studentId,
          type: 'Fee',
          amount: payment.amount,
          method: 'M-Pesa',
          description: `${payment.purpose || 'Fees'} payment via M-Pesa`,
          date: payment.paidAt || new Date(),
          status: 'Completed',
          paymentId: payment._id,
          mpesaReceiptNumber: payment.mpesaReceiptNumber || '',
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );
  } catch (err) {
    console.error('[MPESA BRIDGE ERROR]', err.message);
    throw err;
  }
}

exports.stkPush = async (req, res) => {
  let payment;
  try {
    const schoolId = req.user.schoolId;
    const studentId = req.user._id;
    const { phone, amount, purpose = 'Fees' } = req.body || {};

    if (!mongoose.isValidObjectId(schoolId) || !mongoose.isValidObjectId(studentId)) {
      return res.status(403).json({ message: 'A valid school account is required to make a fee payment.' });
    }
    if (!phone || amount === undefined) {
      return res.status(400).json({ error: 'phone and amount are required.' });
    }
    const normalizedPhone = String(phone);
    if (!/^254\d{9}$/.test(normalizedPhone)) {
      return res.status(400).json({ error: 'Phone must be in 254XXXXXXXXX format.' });
    }
    const amt = Number(amount);
    if (!Number.isSafeInteger(amt) || amt < 1 || amt > 150000) {
      return res.status(400).json({ error: 'Amount must be a whole number between 1 and 150,000.' });
    }
    if (typeof purpose !== 'string' || !purpose.trim() || purpose.length > 120) {
      return res.status(400).json({ error: 'Payment purpose must be a text value of at most 120 characters.' });
    }
    if (!exports.isDarajaConfigured()) {
      return res.status(503).json({
        error: 'M-Pesa checkout is not configured. Contact the school administrator.',
      });
    }

    const callbackToken = crypto.randomBytes(32).toString('hex');
    payment = await Payment.create({
      schoolId,
      studentId,
      amount: amt,
      phone: normalizedPhone,
      purpose: purpose.trim(),
      status: 'pending',
      callbackTokenHash: hashToken(callbackToken),
    });

    const push = await exports.initiateStudentFeeStkPush({
      phone: normalizedPhone,
      amount: amt,
      studentId,
      callbackToken,
    });
    payment.checkoutRequestId = push.checkoutRequestId;
    payment.merchantRequestId = push.merchantRequestId;
    payment.resultCode = '0';
    payment.resultDesc = push.message;
    await payment.save();

    return res.status(202).json({
      message: push.message,
      data: {
        CheckoutRequestID: push.checkoutRequestId,
        MerchantRequestID: push.merchantRequestId,
      },
    });
  } catch (err) {
    if (payment) {
      payment.status = 'failed';
      payment.resultDesc = String(err.message || 'M-Pesa request failed.').slice(0, 500);
      await payment.save();
    }
    if (err.statusCode !== 400 && err.statusCode !== 503) {
      console.error('[MPESA STK PUSH ERROR]', err.response?.data || err.message);
    }
    return res.status(err.statusCode || 502).json({
      error: err.message || 'Failed to initiate payment.',
    });
  }
};

exports.callback = async (req, res) => {
  try {
    const body = req.body || {};
    const stk = body?.Body?.stkCallback;
    if (!stk) return res.status(200).json({ ResultCode: 0, ResultDesc: 'Ignored' });

    const callbackToken = String(req.query?.callbackToken || '');
    const payment = /^[a-f0-9]{64}$/i.test(callbackToken)
      ? await Payment.findOne({
        checkoutRequestId: stk.CheckoutRequestID,
        callbackTokenHash: hashToken(callbackToken),
      })
      : null;
    if (payment) {
      if (payment.status === 'pending') {
        payment.rawCallback = body;
        payment.resultCode = String(stk.ResultCode);
        payment.resultDesc = String(stk.ResultDesc || '').slice(0, 500);

        if (Number(stk.ResultCode) !== 0) {
          payment.status = Number(stk.ResultCode) === 1032 ? 'cancelled' : 'failed';
        } else {
          const items = stk.CallbackMetadata?.Item || [];
          const get = (name) => items.find((item) => item.Name === name)?.Value;
          const receipt = String(get('MpesaReceiptNumber') || '').trim();
          const receivedAmount = Number(get('Amount'));
          const callbackPhone = String(get('PhoneNumber') || '').replace(/\D/g, '');
          const [existingFeeReceipt, existingPlatformReceipt] = await Promise.all([
            Transaction.findOne({ receiptNo: `MP-${receipt}` }).select('_id paymentId').lean(),
            PlatformTransaction.findOne({ providerReference: receipt }).select('_id').lean(),
          ]);
          if (
            !receipt
            || !Number.isSafeInteger(receivedAmount)
            || receivedAmount !== payment.amount
            || callbackPhone !== payment.phone
            || (existingFeeReceipt && String(existingFeeReceipt.paymentId) !== String(payment._id))
            || existingPlatformReceipt
          ) {
            payment.status = 'review';
            payment.resultDesc = 'Provider callback details do not match this payment; manual statement reconciliation is required.';
          } else {
            payment.mpesaReceiptNumber = receipt;
            payment.paidAt = new Date();
            payment.status = 'success';
          }
        }
        await payment.save();
      }

      if (payment.status === 'success') await bridgePaymentToTransaction(payment);
      return res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' });
    }

    try {
      if (String(req.query?.paymentType || '') === 'course_certificate') {
        await processCourseCertificateCallback(stk, body, callbackToken);
      } else {
        const donationHandled = await processDonationCallback(stk, body, callbackToken);
        if (!donationHandled) {
          await processSubscriptionCallback(stk, body, callbackToken);
        }
      }
    } catch (platformPaymentError) {
      console.error('[MPESA PLATFORM CALLBACK ERROR]', platformPaymentError);
      return res.status(500).json({ ResultCode: 1, ResultDesc: 'Retry platform payment callback processing.' });
    }
    return res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' });
  } catch (err) {
    console.error('[MPESA CALLBACK ERROR]', err);
    return res.status(500).json({ ResultCode: 1, ResultDesc: 'Retry payment callback processing.' });
  }
};

async function processDonationCallback(stk, body, callbackToken) {
  if (!/^[a-f0-9]{64}$/i.test(callbackToken)) return false;
  const session = await mongoose.startSession();
  let found = false;
  try {
    await session.withTransaction(async () => {
      const donation = await PlatformDonation.findOne({
        checkoutRequestId: stk.CheckoutRequestID,
        callbackTokenHash: hashToken(callbackToken),
      }).session(session);
      if (!donation) return;
      found = true;
      if (donation.paymentStatus !== 'pending') return;

      donation.rawCallback = body;
      donation.paymentResultCode = String(stk.ResultCode);
      donation.paymentResultDescription = String(stk.ResultDesc || '').slice(0, 500);
      if (Number(stk.ResultCode) !== 0) {
        donation.paymentStatus = 'failed';
        donation.status = 'payment_failed';
        await donation.save({ session });
        return;
      }

      const items = stk.CallbackMetadata?.Item || [];
      const get = (name) => items.find((item) => item.Name === name)?.Value;
      const receipt = String(get('MpesaReceiptNumber') || '').trim();
      const receivedAmount = Number(get('Amount'));
      const callbackPhone = String(get('PhoneNumber') || '').replace(/\D/g, '');
      if (
        !receipt
        || !Number.isInteger(receivedAmount)
        || receivedAmount !== donation.amount
        || callbackPhone !== donation.phone
      ) {
        donation.paymentStatus = 'review';
        donation.status = 'payment_review';
        donation.amountReceived = Number.isFinite(receivedAmount) && receivedAmount >= 0 ? receivedAmount : null;
        donation.mpesaReceiptNumber = receipt;
        await donation.save({ session });
        return;
      }

      const existingReceipt = await PlatformTransaction.findOne({
        providerReference: receipt,
      }).session(session);
      if (existingReceipt) {
        donation.paymentStatus = 'review';
        donation.status = 'payment_review';
        donation.amountReceived = receivedAmount;
        donation.mpesaReceiptNumber = receipt;
        donation.paymentResultDescription = 'This provider receipt is already associated with another transaction.';
        await donation.save({ session });
        return;
      }

      donation.paymentStatus = 'success';
      donation.status = 'confirmed';
      donation.amountReceived = receivedAmount;
      donation.mpesaReceiptNumber = receipt;
      donation.paidAt = new Date();
      await donation.save({ session });
      await creditPlatformDonation({
        donation,
        providerReference: receipt,
        occurredAt: donation.paidAt,
        session,
      });
    });
    return found;
  } catch (error) {
    if (error.code === 11000) {
      await PlatformDonation.updateOne(
        {
          checkoutRequestId: stk.CheckoutRequestID,
          callbackTokenHash: hashToken(callbackToken),
          paymentStatus: 'pending',
        },
        {
          $set: {
            paymentStatus: 'review',
            status: 'payment_review',
            paymentResultDescription: 'This provider receipt is already associated with another transaction.',
          },
        }
      );
      return found;
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

async function processSubscriptionCallback(stk, body, callbackToken) {
  if (!/^[a-f0-9]{64}$/i.test(callbackToken)) return false;
  const session = await mongoose.startSession();
  let found = false;
  try {
    await session.withTransaction(async () => {
      const purchase = await PlatformPurchase.findOne({
        checkoutRequestId: stk.CheckoutRequestID,
        callbackTokenHash: hashToken(callbackToken),
      }).session(session);
      if (!purchase) return;
      found = true;
      if (purchase.paymentStatus !== 'pending') return;

      purchase.rawCallback = body;
      purchase.paymentResultCode = String(stk.ResultCode);
      purchase.paymentResultDescription = String(stk.ResultDesc || '').slice(0, 500);
      if (Number(stk.ResultCode) !== 0) {
        purchase.paymentStatus = 'failed';
        purchase.status = 'payment_failed';
        await purchase.save({ session });
        return;
      }

      const items = stk.CallbackMetadata?.Item || [];
      const get = (name) => items.find((item) => item.Name === name)?.Value;
      const receipt = String(get('MpesaReceiptNumber') || '').trim();
      const receivedAmount = Number(get('Amount'));
      const callbackPhone = String(get('PhoneNumber') || '').replace(/\D/g, '');
      if (
        !receipt
        || !Number.isInteger(receivedAmount)
        || receivedAmount !== purchase.amount
        || callbackPhone !== purchase.phone
      ) {
        purchase.paymentStatus = 'review';
        purchase.status = 'payment_review';
        purchase.amountReceived = Number.isFinite(receivedAmount) && receivedAmount >= 0 ? receivedAmount : null;
        purchase.mpesaReceiptNumber = receipt;
        await purchase.save({ session });
        return;
      }

      const existingReceipt = await PlatformTransaction.findOne({
        providerReference: receipt,
      }).session(session);
      if (existingReceipt) {
        purchase.paymentStatus = 'review';
        purchase.status = 'payment_review';
        purchase.amountReceived = receivedAmount;
        purchase.mpesaReceiptNumber = receipt;
        await purchase.save({ session });
        return;
      }

      purchase.paymentStatus = 'success';
      purchase.status = 'pending_approval';
      purchase.amountReceived = receivedAmount;
      purchase.mpesaReceiptNumber = receipt;
      purchase.paidAt = new Date();
      await purchase.save({ session });
      await creditSubscriptionPayment({
        purchase,
        providerReference: receipt,
        occurredAt: purchase.paidAt,
        session,
      });
    });
    return found;
  } catch (error) {
    if (error.code === 11000) {
      await PlatformPurchase.updateOne(
        {
          checkoutRequestId: stk.CheckoutRequestID,
          callbackTokenHash: hashToken(callbackToken),
          paymentStatus: 'pending',
        },
        {
          $set: {
            paymentStatus: 'review',
            status: 'payment_review',
            paymentResultDescription: 'This provider receipt is already associated with another transaction.',
          },
        }
      );
      return found;
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

exports.getStatus = async (req, res) => {
  try {
    const { checkoutRequestId } = req.params;
    const payment = await Payment.findOne({
      checkoutRequestId,
      studentId: req.user._id,
    }).lean();
    if (!payment) return res.status(404).json({ error: 'Payment not found.' });
    return res.status(200).json({
      status: payment.status,
      amount: payment.amount,
      receipt: payment.mpesaReceiptNumber,
      resultDesc: payment.resultDesc,
      paidAt: payment.paidAt,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch status.' });
  }
};

// Sandbox helper so you can simulate a successful callback without Safaricom
exports.simulateSuccess = async (req, res) => {
  if (process.env.NODE_ENV === 'production' || process.env.MPESA_ENV === 'production') {
    return res.status(404).json({ error: 'Not found.' });
  }
  try {
    const { checkoutRequestId } = req.params;
    const payment = await Payment.findOne({ checkoutRequestId, studentId: req.user._id });
    if (!payment) return res.status(404).json({ error: 'Payment not found.' });
    if (payment.status === 'success') return res.status(200).json({ message: 'Already successful.' });

    payment.status = 'success';
    payment.mpesaReceiptNumber = `SIM${Date.now().toString().slice(-8)}`;
    payment.paidAt = new Date();
    payment.resultDesc = 'Simulated success';
    await payment.save();

    // NEW: bridge to Transaction so finance reports reflect this payment
    await bridgePaymentToTransaction(payment);

    return res.status(200).json({ message: 'Payment marked successful (simulation).' });
  } catch (err) {
    return res.status(500).json({ error: 'Simulation failed.' });
  }
};