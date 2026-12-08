const assert = require('node:assert/strict');
const test = require('node:test');
const PlatformLicense = require('../models/PlatformLicense');
const PlatformLicenseReminder = require('../models/PlatformLicenseReminder');
const School = require('../models/School');
const Staff = require('../models/Schema');
const email = require('../utils/sendEmail');

test('license reminders send at most once per tenant, recipient, and Nairobi date', async (t) => {
  const originals = {
    licenseFind: PlatformLicense.find,
    staffFind: Staff.find,
    schoolFindById: School.findById,
    reminderCreate: PlatformLicenseReminder.create,
    reminderFindOneAndUpdate: PlatformLicenseReminder.findOneAndUpdate,
    reminderUpdateOne: PlatformLicenseReminder.updateOne,
    sendSecurityEmail: email.sendSecurityEmail,
  };
  let reminderExists = false;
  let sentCount = 0;
  let updateCount = 0;
  PlatformLicense.find = () => ({
    select() { return this; },
    lean: async () => [{
      _id: 'license-id',
      tenantType: 'institution',
      tenantId: 'school-id',
      billingPeriod: 'monthly',
      expiresAt: new Date('2026-03-10T12:00:00.000Z'),
    }],
  });
  Staff.find = () => ({
    select() { return this; },
    lean: async () => [{ _id: 'admin-id', name: 'Admin', email: 'admin@example.org' }],
  });
  School.findById = () => ({
    select() { return this; },
    lean: async () => ({ name: 'Test School', code: 'TEST' }),
  });
  PlatformLicenseReminder.create = async (data) => {
    if (reminderExists) {
      const error = new Error('Duplicate reminder');
      error.code = 11000;
      throw error;
    }
    reminderExists = true;
    return { _id: 'reminder-id', ...data };
  };
  PlatformLicenseReminder.findOneAndUpdate = async () => null;
  PlatformLicenseReminder.updateOne = async () => { updateCount += 1; };
  email.sendSecurityEmail = async () => { sentCount += 1; };
  t.after(() => {
    PlatformLicense.find = originals.licenseFind;
    Staff.find = originals.staffFind;
    School.findById = originals.schoolFindById;
    PlatformLicenseReminder.create = originals.reminderCreate;
    PlatformLicenseReminder.findOneAndUpdate = originals.reminderFindOneAndUpdate;
    PlatformLicenseReminder.updateOne = originals.reminderUpdateOne;
    email.sendSecurityEmail = originals.sendSecurityEmail;
  });

  const { runLicenseReminders } = require('../services/platformLicenseReminderService');
  const now = new Date('2026-03-07T10:00:00.000Z');
  await runLicenseReminders(now);
  await runLicenseReminders(now);

  assert.equal(sentCount, 1);
  assert.equal(updateCount, 1);
});

test('license reminder day counts use Nairobi calendar dates', () => {
  const { daysUntilExpiry } = require('../services/platformLicenseReminderService');
  assert.equal(
    daysUntilExpiry(new Date('2026-03-10T00:30:00.000Z'), new Date('2026-03-09T22:30:00.000Z')),
    0
  );
  assert.equal(
    daysUntilExpiry(new Date('2026-03-12T08:00:00.000Z'), new Date('2026-03-05T08:00:00.000Z')),
    7
  );
});
