const axios = require('axios');
const Payment = require('../models/Payment');
const Transaction = require('../models/Transaction');
const Staff = require('../models/Schema');

const BASE = process.env.MPESA_ENV === 'production'
  ? 'https://api.safaricom.co.ke'
  : 'https://sandbox.safaricom.co.ke';

const getTimestamp = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return (
    d.getFullYear().toString() +
    pad(d.getMonth() + 1) +
    pad(d.getDate()) +
    pad(d.getHours()) +
    pad(d.getMinutes()) +
    pad(d.getSeconds())
  );
};

const getToken = async () => {
  const key = process.env.MPESA_CONSUMER_KEY;
  const secret = process.env.MPESA_CONSUMER_SECRET;
  if (!key || !secret) return null;
  const auth = Buffer.from(`${key}:${secret}`).toString('base64');
  const res = await axios.get(
    `${BASE}/oauth/v1/generate?grant_type=client_credentials`,
    { headers: { Authorization: `Basic ${auth}` } }
  );
  return res.data.access_token;
};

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
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  } catch (err) {
    console.error('[MPESA BRIDGE ERROR]', err.message);
    return null;
  }
}

exports.stkPush = async (req, res) => {
  try {
    const schoolId = req.user.schoolId;
    const studentId = req.user._id;
    const { phone, amount, purpose = 'Fees' } = req.body || {};

    if (!phone || !amount) {
      return res.status(400).json({ error: 'phone and amount are required.' });
    }
    if (!/^254\d{9}$/.test(String(phone))) {
      return res.status(400).json({ error: 'Phone must be in 254XXXXXXXXX format.' });
    }
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt < 1 || amt > 150000) {
      return res.status(400).json({ error: 'Amount must be between 1 and 150,000.' });
    }

    // Create pending record first so we have a reference even if the push fails
    const payment = await Payment.create({
      schoolId,
      studentId,
      amount: amt,
      phone,
      purpose,
      status: 'pending',
    });

    const shortcode = process.env.MPESA_SHORTCODE;
    const passkey = process.env.MPESA_PASSKEY;
    const callbackUrl = process.env.MPESA_CALLBACK_URL
      || `${process.env.BACKEND_URL || ''}/api/mpesa/callback`;

    // ---- Sandbox simulation mode if keys aren't set ----
    if (!shortcode || !passkey || !process.env.MPESA_CONSUMER_KEY) {
      await new Promise((r) => setTimeout(r, 800));
      payment.checkoutRequestId = `SIM_${payment._id}`;
      payment.merchantRequestId = `SIM_MERCHANT_${Date.now()}`;
      payment.resultDesc = 'Sandbox simulation — no real push sent';
      await payment.save();

      return res.status(200).json({
        message: 'Simulation mode: no real STK push (MPESA keys not configured).',
        data: {
          CheckoutRequestID: payment.checkoutRequestId,
          MerchantRequestID: payment.merchantRequestId,
          simulated: true,
        },
      });
    }

    const token = await getToken();
    if (!token) {
      payment.status = 'failed';
      payment.resultDesc = 'Unable to obtain Daraja token';
      await payment.save();
      return res.status(500).json({ error: 'Payment gateway unavailable.' });
    }

    const timestamp = getTimestamp();
    const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');
    const accountRef = `SK-${String(studentId).slice(-6)}`;

    const payload = {
      BusinessShortCode: shortcode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: 'CustomerPayBillOnline',
      Amount: Math.round(amt),
      PartyA: phone,
      PartyB: shortcode,
      PhoneNumber: phone,
      CallBackURL: callbackUrl,
      AccountReference: accountRef,
      TransactionDesc: String(purpose).slice(0, 100),
    };

    const darajaRes = await axios.post(
      `${BASE}/mpesa/stkpush/v1/processrequest`,
      payload,
      { headers: { Authorization: `Bearer ${token}` } }
    );

    const data = darajaRes.data || {};
    payment.checkoutRequestId = data.CheckoutRequestID || '';
    payment.merchantRequestId = data.MerchantRequestID || '';
    payment.resultCode = String(data.ResponseCode || '');
    payment.resultDesc = data.ResponseDescription || '';
    await payment.save();

    return res.status(200).json({
      message: data.CustomerMessage || 'STK push sent. Check your phone.',
      data: {
        CheckoutRequestID: data.CheckoutRequestID,
        MerchantRequestID: data.MerchantRequestID,
      },
    });
  } catch (err) {
    console.error('[MPESA STK PUSH ERROR]', err.response?.data || err.message);
    const msg = err.response?.data?.errorMessage
      || err.response?.data?.error
      || 'Failed to initiate payment.';
    return res.status(500).json({ error: msg });
  }
};

exports.callback = async (req, res) => {
  try {
    const body = req.body || {};
    const stk = body?.Body?.stkCallback;
    if (!stk) return res.status(200).json({ ResultCode: 0, ResultDesc: 'Ignored' });

    const payment = await Payment.findOne({ checkoutRequestId: stk.CheckoutRequestID });
    if (!payment) {
      console.warn('[MPESA CALLBACK] Unknown CheckoutRequestID', stk.CheckoutRequestID);
      return res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' });
    }

    payment.rawCallback = body;
    payment.resultCode = String(stk.ResultCode);
    payment.resultDesc = stk.ResultDesc || '';

    if (stk.ResultCode === 0) {
      const items = stk.CallbackMetadata?.Item || [];
      const get = (name) => items.find((i) => i.Name === name)?.Value;
      payment.mpesaReceiptNumber = get('MpesaReceiptNumber') || '';
      payment.paidAt = new Date();
      payment.status = 'success';
    } else {
      payment.status = stk.ResultCode === 1032 ? 'cancelled' : 'failed';
    }
    await payment.save();

    // NEW: bridge to Transaction so finance reports reflect this payment
    if (payment.status === 'success') {
      await bridgePaymentToTransaction(payment);
    }

    return res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' });
  } catch (err) {
    console.error('[MPESA CALLBACK ERROR]', err);
    return res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }
};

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