const mongoose = require('mongoose');
const PlatformLicense = require('../models/PlatformLicense');
const PlatformLicenseReminder = require('../models/PlatformLicenseReminder');
const School = require('../models/School');
const Staff = require('../models/Schema');
const { sendSecurityEmail } = require('../utils/sendEmail');

const TIME_ZONE = 'Africa/Nairobi';
const RETRY_AFTER_MS = 10 * 60 * 1000;
const CHECK_INTERVAL_MS = 5 * 60 * 1000;
let schedulerTimer;
let schedulerRunning = false;

function localDateKey(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function daysUntilExpiry(expiresAt, now) {
  const expiryDay = Date.parse(`${localDateKey(new Date(expiresAt))}T00:00:00Z`);
  const today = Date.parse(`${localDateKey(now)}T00:00:00Z`);
  return Math.round((expiryDay - today) / 86400000);
}

async function claimReminder(license, recipient, reminderDate, daysRemaining, now) {
  const key = {
    licenseId: license._id,
    recipientId: recipient._id,
    reminderDate,
  };
  try {
    return await PlatformLicenseReminder.create({
      ...key,
      daysRemaining,
      status: 'sending',
      attempts: 1,
      lastAttemptAt: now,
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    return PlatformLicenseReminder.findOneAndUpdate(
      {
        ...key,
        $or: [
          { status: 'failed', lastAttemptAt: mongoose.trusted({ $lt: new Date(now.getTime() - RETRY_AFTER_MS) }) },
          { status: 'sending', lastAttemptAt: mongoose.trusted({ $lt: new Date(now.getTime() - RETRY_AFTER_MS) }) },
        ],
      },
      {
        $set: { status: 'sending', daysRemaining, lastAttemptAt: now, lastError: '' },
        $inc: { attempts: 1 },
      },
      { returnDocument: 'after' }
    );
  }
}

async function getTenantName(license) {
  if (license.tenantType === 'institution') {
    const school = await School.findById(license.tenantId).select('name code').lean();
    return school ? `${school.name} (${school.code})` : 'Institution';
  }
  const organization = await Staff.findOne({
    _id: license.tenantId,
    role: 'org-admin',
  }).select('orgName name').lean();
  return organization?.orgName || organization?.name || 'Organization';
}

async function runLicenseReminders(now = new Date()) {
  const [licenses, recipients] = await Promise.all([
    PlatformLicense.find({
      status: 'active',
      billingPeriod: mongoose.trusted({ $ne: 'lifetime' }),
      expiresAt: mongoose.trusted({ $ne: null }),
    }).select('tenantType tenantId billingPeriod expiresAt').lean(),
    Staff.find({ role: 'system-admin', isActive: true })
      .select('name email')
      .lean(),
  ]);
  if (!recipients.length) {
    console.warn('[PLATFORM_LICENSE_REMINDERS] No active system administrator recipients found.');
    return { sent: 0, failed: 0 };
  }

  const reminderDate = localDateKey(now);
  const frontendUrl = String(process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
  let sent = 0;
  let failed = 0;

  for (const license of licenses) {
    const daysRemaining = daysUntilExpiry(license.expiresAt, now);
    if (daysRemaining < 0 || daysRemaining > 7) continue;

    const tenantName = await getTenantName(license);
    const deadline = new Date(license.expiresAt).toLocaleString('en-KE', {
      timeZone: TIME_ZONE,
      dateStyle: 'full',
      timeStyle: 'short',
    });
    const hoursRemaining = Math.max(0, Math.ceil((new Date(license.expiresAt).getTime() - now.getTime()) / 3600000));
    const subject = daysRemaining === 0
      ? `License expires today: ${tenantName}`
      : `License payment reminder: ${tenantName}`;
    const message = daysRemaining === 0
      ? `The ${license.billingPeriod} license for ${tenantName} reaches its deadline at ${deadline} (${hoursRemaining} hours remaining). Review payment status and freeze access if payment has not cleared.`
      : `The ${license.billingPeriod} license for ${tenantName} expires at ${deadline}. ${daysRemaining} calendar day(s), about ${hoursRemaining} hour(s), remain. Contact the tenant and prepare to freeze access if payment is not confirmed.`;

    for (const recipient of recipients) {
      const claim = await claimReminder(license, recipient, reminderDate, daysRemaining, now);
      if (!claim) continue;
      try {
        await sendSecurityEmail(
          recipient.email,
          subject,
          `Hello ${recipient.name || 'System Administrator'},\n\n${message}\n\nReview licenses in SomeshaKakuma: ${frontendUrl}/system-admin/dashboard\n\nNo tenant data is deleted when access is frozen.`
        );
        await PlatformLicenseReminder.updateOne(
          { _id: claim._id, status: 'sending' },
          { $set: { status: 'sent', sentAt: new Date(), lastError: '' } }
        );
        sent += 1;
      } catch (error) {
        await PlatformLicenseReminder.updateOne(
          { _id: claim._id, status: 'sending' },
          { $set: { status: 'failed', lastError: String(error.message || 'Email delivery failed.').slice(0, 500) } }
        );
        console.error('[PLATFORM_LICENSE_REMINDER_EMAIL]', error.message);
        failed += 1;
      }
    }
  }
  return { sent, failed };
}

function startPlatformLicenseReminderScheduler() {
  if (schedulerTimer) return;
  const run = async () => {
    if (schedulerRunning) return;
    schedulerRunning = true;
    try {
      await runLicenseReminders();
    } catch (error) {
      console.error('[PLATFORM_LICENSE_REMINDER_JOB]', error);
    } finally {
      schedulerRunning = false;
    }
  };
  void run();
  schedulerTimer = setInterval(run, CHECK_INTERVAL_MS);
  schedulerTimer.unref?.();
}

module.exports = {
  daysUntilExpiry,
  runLicenseReminders,
  startPlatformLicenseReminderScheduler,
};
