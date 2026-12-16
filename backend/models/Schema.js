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
    bio:        { type: String, default: '', trim: true, maxlength: 500 },
    phone:      { type: String, default: '', trim: true, maxlength: 30 },
    location:   { type: String, default: '', trim: true, maxlength: 100 },
    avatar:     { type: String, default: '', maxlength: 2048 },
    department: { type: String, default: 'Unassigned', trim: true, maxlength: 120 },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
      index: true,
    },

    // ── Organization metadata (populated only when role='org-admin') ──
    orgName:    { type: String, default: '', trim: true, maxlength: 200 },
    orgLogo:    { type: String, default: '', maxlength: 2048 },
    orgAddress: { type: String, default: '', trim: true, maxlength: 500 },
    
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
    dashboardTourCompletedAt: { type: Date, default: null },
    dashboardTourSeenAt: { type: Date, default: null },

    // =========================================================
    // NEW: INSTRUCTOR — CLASS TEACHER
    // An instructor optionally oversees one class+stream for
    // daily attendance marking and daily attendance reports.
    // =========================================================
    isClassTeacher: {
      type: Boolean,
      default: false,
      index: true,
    },
    classTeacherClassId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Class',
      default: null,
    },
    classTeacherStreamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ClassStream',
      default: null,
    },

    // =========================================================
    // STUDENT-SPECIFIC FIELDS (populated only when role='student')
    // =========================================================
    dateOfBirth:   { type: Date, default: null },
    gender:        {
      type: String,
      enum: ['Male', 'Female', 'Other', 'Prefer not to say', null],
      default: null,
    },
    nationality:   { type: String, default: '', trim: true, maxlength: 60 },

    studentPhone:  { type: String, default: '', trim: true, maxlength: 20 },
    personalEmail: { type: String, default: '', lowercase: true, trim: true, maxlength: 254 },

    guardianName:         { type: String, default: '', trim: true, maxlength: 120 },
    guardianPhone:        { type: String, default: '', trim: true, maxlength: 20 },
    guardianEmail:        { type: String, default: '', lowercase: true, trim: true, maxlength: 254 },
    guardianRelationship: { type: String, default: 'Guardian', trim: true, maxlength: 40 },

    admissionDate:         Date,
    medicalCondition:      { type: String, default: '', trim: true, maxlength: 1000 },
    medicalRecommendation: { type: String, default: '', trim: true, maxlength: 1000 },
    photoUrl:              { type: String, default: '', maxlength: 2048 },

    isSystemGeneratedEmail: { type: Boolean, default: false },

    role: {
      type: String,
      enum: [
        'finance',
        'instructor',
        'sch-admin',
        'librarian',
        'org-admin',
        'student',
        'individual',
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
    safeguardingOfficer: { type: Boolean, default: false, index: true },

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
    otpHourlyCount: { type: Number, default: 0, min: 0, select: false },
    otpHourlyWindowStartedAt: { type: Date, default: null, select: false },

    // =========================================================
    // PASSWORD RESET
    // =========================================================
    resetPasswordToken:  { type: String, default: null, select: false },
    resetPasswordExpire: { type: Date,   default: null, select: false },
    invitationTokenHash: { type: String, default: null, select: false },
    invitationExpiresAt: { type: Date,   default: null, select: false },
    passwordChangedAt:   { type: Date,   default: null, select: false },
    lastPasswordResetAt: { type: Date,   default: null, select: false },

    // =========================================================
    // LOGIN SECURITY
    // =========================================================
    failedLoginAttempts: { type: Number, default: 0, min: 0, select: false },
    lockUntil:           { type: Date,   default: null, select: false },
    lastLoginAt:         { type: Date,   default: null, select: false },
    sessionVersion:      { type: Number, default: 0, min: 0, select: false },
    sessionIdleTimeoutMinutes: {
      type: Number,
      enum: [10, 15, 30],
      default: 30,
    },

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

staffSchema.index({ schoolId: 1, role: 1 });
staffSchema.index({ role: 1, isActive: 1 });
staffSchema.index({ schoolId: 1, role: 1, isActive: 1 });

module.exports = mongoose.model('Staff', staffSchema);