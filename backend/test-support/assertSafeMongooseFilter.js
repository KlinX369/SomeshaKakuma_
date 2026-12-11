const mongoose = require('mongoose');

const filterProbe = mongoose.models.AuthFilterProbe || mongoose.model(
  'AuthFilterProbe',
  new mongoose.Schema({
    _id: String,
    role: String,
    userId: String,
    courseId: mongoose.Schema.Types.ObjectId,
    learnerId: mongoose.Schema.Types.ObjectId,
    assignmentId: mongoose.Schema.Types.Mixed,
    status: String,
    score: Number,
    createdAt: Date,
    isPublished: Boolean,
    tokenHash: String,
    resetPasswordToken: String,
    resetPasswordExpire: Date,
    expiresAt: Date,
    invitationTokenHash: String,
    invitationExpiresAt: Date,
    isActive: Boolean,
    otpHourlyWindowStartedAt: Date,
    otpHourlyCount: Number,
  })
);

function stripTrustedMarkers(value) {
  if (Array.isArray(value)) return value.map(stripTrustedMarkers);
  if (
    value instanceof Date
    || value instanceof mongoose.Types.ObjectId
    || !value
    || typeof value !== 'object'
  ) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, nestedValue]) => [key, stripTrustedMarkers(nestedValue)])
  );
}

module.exports = (filter) => {
  const sanitizedFilter = mongoose.sanitizeFilter(filter);
  filterProbe.find(sanitizedFilter).cast(filterProbe);
  return stripTrustedMarkers(filter);
};
