const PlatformFinanceAccount = require('../models/PlatformFinanceAccount');
const PlatformTransaction = require('../models/PlatformTransaction');

async function creditSubscriptionPayment({
  purchase,
  providerReference,
  createdBy = null,
  occurredAt = new Date(),
  session,
}) {
  const billingPeriod = purchase.billingPeriod === 'annual'
    ? 'yearly'
    : purchase.billingPeriod || 'yearly';
  const [transaction] = await PlatformTransaction.create([{
    idempotencyKey: `purchase:${purchase._id}`,
    direction: 'credit',
    category: 'subscription_payment',
    amount: purchase.amountReceived,
    currency: purchase.currency,
    reference: providerReference,
    providerReference,
    counterpartyName: purchase.tenantType === 'institution'
      ? purchase.schoolName
      : purchase.organizationName,
    counterpartyEmail: purchase.adminEmail,
    description: `${billingPeriod} ${purchase.tenantType} software license`,
    purchaseId: purchase._id,
    createdBy,
    occurredAt,
  }], { session });

  await PlatformFinanceAccount.updateOne(
    { _id: 'primary' },
    {
      $setOnInsert: { currency: purchase.currency },
      $inc: {
        availableBalance: purchase.amountReceived,
        totalReceived: purchase.amountReceived,
      },
    },
    { upsert: true, session }
  );
  return transaction;
}

async function creditPlatformDonation({
  donation,
  providerReference,
  createdBy = null,
  occurredAt = new Date(),
  session,
}) {
  const [transaction] = await PlatformTransaction.create([{
    idempotencyKey: `donation:${donation._id}`,
    direction: 'credit',
    category: 'donation',
    amount: donation.amountReceived,
    currency: donation.currency,
    reference: providerReference,
    providerReference,
    counterpartyName: donation.donorName,
    counterpartyEmail: donation.donorEmail,
    description: 'M-Pesa donation to SomeshaKakuma',
    donationId: donation._id,
    createdBy,
    occurredAt,
  }], { session });

  await PlatformFinanceAccount.updateOne(
    { _id: 'primary' },
    {
      $setOnInsert: { currency: donation.currency },
      $inc: {
        availableBalance: donation.amountReceived,
        totalReceived: donation.amountReceived,
      },
    },
    { upsert: true, session }
  );
  return transaction;
}

async function creditCourseCertificatePayment({ payment, course, learner, providerReference, occurredAt, session }) {
  const [transaction] = await PlatformTransaction.create([{
    idempotencyKey: `course-certificate:${payment._id}`,
    direction: 'credit',
    category: 'course_certificate',
    amount: payment.amount,
    currency: 'KES',
    reference: providerReference,
    providerReference,
    counterpartyName: learner.name || learner.email,
    counterpartyEmail: learner.email,
    description: `Certificate fee for ${course.title}`.slice(0, 300),
    courseCertificatePaymentId: payment._id,
    occurredAt: occurredAt || new Date(),
  }], { session });

  await PlatformFinanceAccount.updateOne(
    { _id: 'primary' },
    {
      $setOnInsert: { currency: 'KES' },
      $inc: { availableBalance: payment.amount, totalReceived: payment.amount },
    },
    { upsert: true, session }
  );
  return transaction;
}

module.exports = {
  creditSubscriptionPayment,
  creditPlatformDonation,
  creditCourseCertificatePayment,
};
