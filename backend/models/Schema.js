// models/Schema.js
const mongoose = require('mongoose');

const staffSchema = new mongoose.Schema(
  {
    email: { type: String, required: [true, 'Email is required'], lowercase: true, trim: true, unique: true, index: true, maxlength: 254 },
    password: { type: String, default: null, select: false },

    googleId:   { type: String, unique: true, sparse: true, index: true },
    linkedinId: { type: String, unique: true, sparse: true, index: true },
    githubId:   { type: String, unique: true, sparse: true, index: true },
    tiktokId:   { type: String, unique: true, sparse: true, index: true },

    authMethods: {
      type: [String],
      enum: ['password', 'google', 'github', 'linkedin', 'tiktok'],
      default: [],
    },

    name:       { type: String, default: 'New User', trim: true, maxlength: 120 },
    avatar:     { type: String, default: '', maxlength: 2048 },
    department: { type: String, default: 'Unassigned', trim: true, maxlength: 120 },
    
    studentId:  { type: String, default: '', trim: true, maxlength: 120, index: true },

    // Multi-Tenant Link
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      default: null,
      index: true,
    },
    // Organization Link
    orgId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Staff',
      default: null,
      index: true,
    },

    // NEW: Student Class Link
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Class',
      default: null,
      index: true,
    },
        streamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ClassStream',
      default: null,
      index: true,
    },

    // NEW: Forces student to see enrollment form on first login
    hasCompletedEnrollment: {
      type: Boolean,
      default: false,
      index: true,
    },

    role: {
      type: String,
      enum: [
        'finance',
        'instructor',
        'sch-admin',
        'librarian',
        'org-admin',
        'student',
        'system-admin',
        'academic',
        // ── legacy ──
        'admin',
        'tutor',
      ],
      default: 'student',
      index: true,
    },

    checkedIn:  { type: Boolean, default: false },
    isVerified: { type: Boolean, default: false, index: true },
    isActive:   { type: Boolean, default: true,  index: true },

    // =========================================================
    // OTP
    // =========================================================
    otpHash:       { type: String, default: null, select: false },
    otpExpiry:     { type: Date,   default: null, select: false },
    otpPurpose: {
      type: String,
      enum: ['authentication', 'password-reset', null],
      default: null,
      select: false,
    },
    otpAttempts:   { type: Number, default: 0, min: 0, select: false },
    otpLastSentAt: { type: Date,   default: null, select: false },

    otpDailyCount:   { type: Number, default: 0, min: 0, select: false },
    otpDailyResetAt: { type: Date,   default: null, select: false },

    // =========================================================
    // PASSWORD RESET
    // =========================================================
    resetPasswordToken:  { type: String, default: null, select: false },
    resetPasswordExpire: { type: Date,   default: null, select: false },
    passwordChangedAt:   { type: Date,   default: null, select: false },
    lastPasswordResetAt: { type: Date,   default: null, select: false },

    // =========================================================
    // LOGIN SECURITY
    // =========================================================
    failedLoginAttempts: { type: Number, default: 0, min: 0, select: false },
    lockUntil:           { type: Date,   default: null, select: false },
    lastLoginAt:         { type: Date,   default: null, select: false },
    sessionVersion:      { type: Number, default: 0, min: 0, select: false },

    // =========================================================
    // ACTIVITY
    // =========================================================
    firstSeenAt:      { type: Date,   default: null, index: true },
    lastVisitAt:      { type: Date,   default: null, index: true },
    lastSeenAt:       { type: Date,   default: null, index: true },
    totalTimeSeconds: { type: Number, default: 0, min: 0 },
    loginCount:       { type: Number, default: 0, min: 0 },
  },
  {
    timestamps: true,
    strict: true,
  }
);

module.exports = mongoose.model('Staff', staffSchema);