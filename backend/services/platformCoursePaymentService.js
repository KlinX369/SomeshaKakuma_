const crypto = require('crypto');
const mongoose = require('mongoose');
const PlatformCourse = require('../models/PlatformCourse');
const PlatformCoursePayment = require('../models/PlatformCoursePayment');
const PlatformCourseEnrollment = require('../models/PlatformCourseEnrollment');
const PlatformCourseCertificate = require('../models/PlatformCourseCertificate');
const PlatformFinanceService = require('./platformFinanceService');
const PlatformTransaction = require('../models/PlatformTransaction');
const Transaction = require('../models/Transaction');
const Staff = require('../models/Schema');
const {
  getCourseProgress,
  issueCourseCertificate,
  refreshEnrollmentCompletion,
} = require('./platformCourseCertificateService');

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
const isToken = (token) => /^[a-f0-9]{64}$/i.test(String(token || ''));

async function processCourseCertificateCallback(stk, body, callbackToken) {
  if (!isToken(callbackToken) || !stk?.CheckoutRequestID) return false;
  const session = await mongoose.startSession();
  let found = false;
  try {
    await session.withTransaction(async () => {
      const payment = await PlatformCoursePayment.findOne({
        checkoutRequestId: stk.CheckoutRequestID,
        callbackTokenHash: hashToken(callbackToken),
      }).session(session);
      if (!payment) return;
      found = true;
      if (payment.status !== 'pending') return;

      payment.rawCallback = body;
      payment.paymentResultCode = String(stk.ResultCode);
      payment.paymentResultDescription = String(stk.ResultDesc || '').slice(0, 500);
      if (Number(stk.ResultCode) !== 0) {
        payment.status = Number(stk.ResultCode) === 1032 ? 'failed' : 'failed';
        await payment.save({ session });
        return;
      }

      const items = stk.CallbackMetadata?.Item || [];
      const get = (name) => items.find((item) => item.Name === name)?.Value;
      const receipt = String(get('MpesaReceiptNumber') || '').trim();
      const amount = Number(get('Amount'));
      const phone = String(get('PhoneNumber') || '').replace(/\D/g, '');
      const [existingPlatformReceipt, existingFeeReceipt] = await Promise.all([
        PlatformTransaction.findOne({ providerReference: receipt }).session(session),
        Transaction.findOne({ receiptNo: `MP-${receipt}` }).session(session),
      ]);
      if (
        !receipt
        || !Number.isSafeInteger(amount)
        || amount !== payment.amount
        || phone !== payment.phone
        || existingPlatformReceipt
        || existingFeeReceipt
      ) {
        payment.status = 'review';
        payment.mpesaReceiptNumber = receipt;
        payment.paymentResultDescription = 'Provider callback details do not match this certificate payment; manual statement reconciliation is required.';
        await payment.save({ session });
        return;
      }

      const [course, learner, enrollment, certificate] = await Promise.all([
        PlatformCourse.findOne({ _id: payment.courseId, status: 'published' }).session(session),
        Staff.findOne({ _id: payment.learnerId, role: 'individual', isActive: true }).session(session),
        PlatformCourseEnrollment.findOne({
          courseId: payment.courseId,
          learnerId: payment.learnerId,
        }).session(session),
        PlatformCourseCertificate.findOne({
          courseId: payment.courseId,
          learnerId: payment.learnerId,
        }).session(session),
      ]);
      if (!course || !learner || !enrollment || certificate) {
        payment.status = 'review';
        payment.mpesaReceiptNumber = receipt;
        payment.paymentResultDescription = 'Course eligibility changed while payment was processing; contact support for reconciliation.';
        await payment.save({ session });
        return;
      }
      const progress = await getCourseProgress(course._id, learner._id, session);
      if (!progress?.eligible) {
        payment.status = 'review';
        payment.mpesaReceiptNumber = receipt;
        payment.paymentResultDescription = 'Course completion could not be confirmed; contact support for reconciliation.';
        await payment.save({ session });
        return;
      }

      await refreshEnrollmentCompletion(progress, session);
      await issueCourseCertificate({ course, learner, payment, session });
      payment.status = 'success';
      payment.mpesaReceiptNumber = receipt;
      payment.paidAt = new Date();
      await payment.save({ session });
      await PlatformFinanceService.creditCourseCertificatePayment({
        payment,
        course,
        learner,
        providerReference: receipt,
        occurredAt: payment.paidAt,
        session,
      });
    });
    return found;
  } catch (error) {
    if (error.code === 11000) {
      await PlatformCoursePayment.updateOne(
        {
          checkoutRequestId: stk.CheckoutRequestID,
          callbackTokenHash: hashToken(callbackToken),
          status: 'pending',
        },
        {
          $set: {
            status: 'review',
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

module.exports = { processCourseCertificateCallback };
