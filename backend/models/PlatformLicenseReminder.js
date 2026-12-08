const mongoose = require('mongoose');

const platformLicenseReminderSchema = new mongoose.Schema({
  licenseId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformLicense', required: true },
  recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  reminderDate: { type: String, required: true },
  daysRemaining: { type: Number, min: 0, max: 7, required: true },
  status: { type: String, enum: ['sending', 'sent', 'failed'], default: 'sending', index: true },
  attempts: { type: Number, min: 0, default: 0 },
  lastAttemptAt: { type: Date, default: Date.now },
  sentAt: { type: Date, default: null },
  lastError: { type: String, maxlength: 500, default: '' },
}, { timestamps: true });

platformLicenseReminderSchema.index(
  { licenseId: 1, recipientId: 1, reminderDate: 1 },
  { unique: true }
);

module.exports = mongoose.model('PlatformLicenseReminder', platformLicenseReminderSchema);
