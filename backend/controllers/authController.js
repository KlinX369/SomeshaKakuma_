// controllers/authController.js
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Schema = require('../models/Schema');
const { sendOTPEmail, sendSecurityEmail } = require('../utils/sendEmail');

/* =========================================================
   CONSTANTS
   ========================================================= */
const OTP_TTL_MS              = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS        = 5;
const OTP_RESEND_COOLDOWN_MS  = 60 * 1000;
const OTP_DAILY_LIMIT         = 5;
const LOGIN_MAX_FAILURES      = 5;
const LOGIN_LOCK_MS           = 15 * 60 * 1000;
const RESET_TTL_MS            = 15 * 60 * 1000;
const BCRYPT_ROUNDS           = 12;
const BCRYPT_MAX_INPUT_BYTES  = 72;

const ALL_ROLES = [
  'finance', 'instructor', 'sch-admin', 'librarian',
  'org-admin', 'student', 'system-admin', 'academic',
];

/* =========================================================
   HELPERS
   ========================================================= */
const hashToken = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const generateOTP = () => crypto.randomInt(100000, 1000000).toString();
const generateOpaqueToken = () => crypto.randomBytes(48).toString('hex');

let _dummyHashCache = null;
async function getDummyHash() {
  if (!_dummyHashCache) {
    _dummyHashCache = await bcrypt.hash('__dummy_never_matches__', BCRYPT_ROUNDS);
  }
  return _dummyHashCache;
}

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: String(user._id),
    email: user.email || '',
    name: user.name || 'User',
    role: user.role,
    department: user.department || 'Unassigned',
    avatar: user.avatar || user.photoUrl || '',
    photoUrl: user.photoUrl || user.avatar || '',
    isVerified: Boolean(user.isVerified),
    isActive: Boolean(user.isActive),
    safeguardingOfficer: Boolean(user.safeguardingOfficer),
    // NEW: enrollment + placement (needed by frontend gate and dashboards)
    hasCompletedEnrollment: Boolean(user.hasCompletedEnrollment),
    classId: user.classId ? String(user.classId) : null,
    streamId: user.streamId ? String(user.streamId) : null,
  };
}
exports.sanitizeUser = sanitizeUser;

function isSystemAdminBootstrap(email) {
  const bootstrap = String(process.env.ADMIN_BOOTSTRAP_EMAIL || '').toLowerCase().trim();
  return !!bootstrap && bootstrap === String(email || '').toLowerCase().trim();
}

function getClientIp(req) {
  return req.ip || req.socket?.remoteAddress || '';
}
function getClientUA(req) {
  return String(req.get('user-agent') || '').slice(0, 512);
}

/* =========================================================
   DAILY OTP RATE LIMIT
   ========================================================= */
function utcDayStart(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function checkOtpDailyLimit(user) {
  const now = new Date();
  const dayStart = utcDayStart(now);

  let resetAt = user.otpDailyResetAt ? new Date(user.otpDailyResetAt) : null;
  let count = Number(user.otpDailyCount || 0);

  if (!resetAt || resetAt.getTime() < dayStart.getTime()) {
    resetAt = now;
    count = 0;
  }

  if (count >= OTP_DAILY_LIMIT) {
    return { allowed: false, remaining: 0, resetAt, count };
  }
  return { allowed: true, remaining: OTP_DAILY_LIMIT - count - 1, resetAt, count };
}

function incrementOtpDailyCount(user) {
  const now = new Date();
  const dayStart = utcDayStart(now);
  const resetAt = user.otpDailyResetAt ? new Date(user.otpDailyResetAt) : null;

  if (!resetAt || resetAt.getTime() < dayStart.getTime()) {
    user.otpDailyCount = 1;
    user.otpDailyResetAt = now;
  } else {
    user.otpDailyCount = Number(user.otpDailyCount || 0) + 1;
  }
}

/* =========================================================
   REGISTER
   ========================================================= */
exports.registerStaff = async (req, res) => {
  try {
    const email = String(req.body.email || '').toLowerCase().trim();
    const password = String(req.body.password || '');
    const name = String(req.body.name || 'New User').trim().slice(0, 120);

    const existing = await Schema.findOne({ email });
    if (existing) {
      return res.status(400).json({ message: 'Unable to register with these credentials.' });
    }

    const role = isSystemAdminBootstrap(email) ? 'system-admin' : 'student';
    const hashedPassword = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const otp = generateOTP();

    const user = new Schema({
      email,
      password: hashedPassword,
      name,
      role,
      department: role === 'system-admin' ? 'Administration' : 'Unassigned',
      isVerified: false,
      isActive: true,
      authMethods: ['password'],
      otpHash: hashToken(otp),
      otpExpiry: new Date(Date.now() + OTP_TTL_MS),
      otpPurpose: 'authentication',
      otpAttempts: 0,
      otpLastSentAt: new Date(),
      otpDailyCount: 1,
      otpDailyResetAt: new Date(),
      firstSeenAt: new Date(),
    });

    await user.save();

    try {
      if (process.env.NODE_ENV !== 'test') {
        await sendOTPEmail(email, otp, 'authentication');
      }
    } catch (emailErr) {
      console.error('[REGISTER_EMAIL_ERROR]', emailErr.message);
    }

    return res.status(201).json({
      message: 'Registration successful. Check your email for the verification code.',
      requiresOTP: true,
      email,
    });
  } catch (err) {
    console.error('[REGISTER_ERROR]', err);
    return res.status(500).json({ message: 'Registration failed. Please try again.' });
  }
};

/* =========================================================
   LOGIN
   ========================================================= */
exports.loginStaff = async (req, res) => {
  try {
    const email = String(req.body.email || '').toLowerCase().trim();
    const password = String(req.body.password || '');
    const ip = getClientIp(req);

    const user = await Schema.findOne({ email }).select(
      '+password +failedLoginAttempts +lockUntil +isActive +isVerified +sessionVersion +otpLastSentAt +otpDailyCount +otpDailyResetAt'
    );

    const dummy = await getDummyHash();

    if (!user || !user.password || !user.isActive) {
      await bcrypt.compare(password, dummy).catch(() => {});
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    if (user.lockUntil && new Date(user.lockUntil).getTime() > Date.now()) {
      await bcrypt.compare(password, dummy).catch(() => {});
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      const failures = Number(user.failedLoginAttempts || 0) + 1;
      user.failedLoginAttempts = failures;
      if (failures >= LOGIN_MAX_FAILURES) {
        user.lockUntil = new Date(Date.now() + LOGIN_LOCK_MS);
        user.failedLoginAttempts = 0;
        if (process.env.NODE_ENV !== 'test') {
          sendSecurityEmail(
            user.email,
            'SomeshaKakuma: account temporarily locked',
            `Too many failed login attempts from IP ${ip}. Your account has been locked for 15 minutes.\n\nIf this was not you, please reset your password immediately.`
          ).catch(() => {});
        }
      }
      await user.save();
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    // ── NEW: students authenticate with username + password only (no OTP) ──
    // Auto-generated student usernames aren't deliverable email addresses,
    // so OTP-by-email cannot work for them. Skip OTP for the student role.
    if (user.role === 'student') {
      const now = new Date();
      user.lastLoginAt = now;
      user.lastVisitAt = now;
      user.lastSeenAt = now;
      user.loginCount = Number(user.loginCount || 0) + 1;
      if (!user.firstSeenAt) user.firstSeenAt = now;
      user.failedLoginAttempts = 0;
      user.lockUntil = null;
      user.sessionVersion = Number(user.sessionVersion || 0) + 1;
      await user.save();

      const token = jwt.sign(
        { id: String(user._id), role: user.role, sv: user.sessionVersion },
        process.env.JWT_SECRET,
        { expiresIn: '24h' }
      );

      return res.status(200).json({
        message: 'Authentication successful.',
        token,
        user: sanitizeUser(user),
      });
    }

    const limit = checkOtpDailyLimit(user);
    if (!limit.allowed) {
      const resetAtISO = limit.resetAt.toISOString();
      return res.status(429).json({
        message: `You have reached the daily OTP limit (${OTP_DAILY_LIMIT}). Please try again after ${resetAtISO}.`,
        resetAt: resetAtISO,
      });
    }

    if (isSystemAdminBootstrap(user.email) && user.role !== 'system-admin') {
      user.role = 'system-admin';
    }

    if (user.otpLastSentAt && Date.now() - new Date(user.otpLastSentAt).getTime() < OTP_RESEND_COOLDOWN_MS) {
      return res.status(429).json({ message: 'Please wait before requesting another code.' });
    }

    const otp = generateOTP();
    user.otpHash = hashToken(otp);
    user.otpExpiry = new Date(Date.now() + OTP_TTL_MS);
    user.otpPurpose = 'authentication';
    user.otpAttempts = 0;
    user.otpLastSentAt = new Date();
    user.failedLoginAttempts = 0;
    user.lockUntil = null;

    incrementOtpDailyCount(user);

    await user.save();

    if (process.env.NODE_ENV !== 'test') {
      await sendOTPEmail(user.email, otp, 'authentication');
    }

    return res.status(200).json({
      message: 'Credentials verified. OTP sent to email.',
      requiresOTP: true,
      email: user.email,
      otpRemainingToday: limit.remaining,
    });
  } catch (err) {
    console.error('[LOGIN_ERROR]', err);
    return res.status(500).json({ message: 'Login failed. Please try again.' });
  }
};

/* =========================================================
   VERIFY OTP
   ========================================================= */
exports.verifyOTP = async (req, res) => {
  try {
    const email = String(req.body.email || '').toLowerCase().trim();
    const otp = String(req.body.otp || '').trim();

    const user = await Schema.findOne({ email }).select(
      '+otpHash +otpExpiry +otpAttempts +otpPurpose +isActive +sessionVersion +isVerified'
    );

    if (!user || !user.isActive) return res.status(400).json({ error: 'Invalid or expired code.' });
    if (!user.otpHash || !user.otpExpiry || user.otpPurpose !== 'authentication') {
      return res.status(400).json({ error: 'Invalid or expired code.' });
    }

    if (new Date(user.otpExpiry).getTime() < Date.now()) {
      user.otpHash = null; user.otpExpiry = null; user.otpPurpose = null; user.otpAttempts = 0;
      await user.save();
      return res.status(400).json({ error: 'Code expired. Please request a new one.' });
    }

    const attempts = Number(user.otpAttempts || 0);
    if (attempts >= OTP_MAX_ATTEMPTS) {
      user.otpHash = null; user.otpExpiry = null; user.otpPurpose = null; user.otpAttempts = 0;
      await user.save();
      return res.status(400).json({ error: 'Too many attempts. Request a new code.' });
    }

    if (hashToken(otp) !== user.otpHash) {
      user.otpAttempts = attempts + 1;
      await user.save();
      return res.status(400).json({ error: 'Invalid or expired code.' });
    }

    user.otpHash = null; user.otpExpiry = null; user.otpPurpose = null; user.otpAttempts = 0;
    user.isVerified = true;
    user.lastLoginAt = new Date();
    user.lastVisitAt = new Date();
    user.lastSeenAt = new Date();
    user.loginCount = Number(user.loginCount || 0) + 1;
    if (!user.firstSeenAt) user.firstSeenAt = new Date();
    user.sessionVersion = Number(user.sessionVersion || 0) + 1;
    await user.save();

    const token = jwt.sign(
      { id: String(user._id), role: user.role, sv: user.sessionVersion },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    return res.status(200).json({
      message: 'Authentication successful.',
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    console.error('[VERIFY_OTP_ERROR]', err);
    return res.status(500).json({ error: 'Verification failed. Please try again.' });
  }
};

/* =========================================================
   RESEND OTP
   ========================================================= */
exports.resendOTP = async (req, res) => {
  const generic = { message: 'If the account exists, a new code has been sent.' };
  try {
    const email = String(req.body.email || '').toLowerCase().trim();
    const purpose = req.body.purpose === 'password-reset' ? 'password-reset' : 'authentication';

    const user = await Schema.findOne({ email }).select('+otpLastSentAt +isActive +otpDailyCount +otpDailyResetAt');
    if (!user || !user.isActive) return res.status(200).json(generic);

    if (user.otpLastSentAt && Date.now() - new Date(user.otpLastSentAt).getTime() < OTP_RESEND_COOLDOWN_MS) {
      return res.status(429).json({ message: 'Please wait before requesting another code.' });
    }

    const limit = checkOtpDailyLimit(user);
    if (!limit.allowed) {
      return res.status(429).json({
        message: `Daily OTP limit reached (${OTP_DAILY_LIMIT}). Try again tomorrow.`,
        resetAt: limit.resetAt.toISOString(),
      });
    }

    const otp = generateOTP();
    user.otpHash = hashToken(otp);
    user.otpExpiry = new Date(Date.now() + OTP_TTL_MS);
    user.otpPurpose = purpose;
    user.otpAttempts = 0;
    user.otpLastSentAt = new Date();
    incrementOtpDailyCount(user);
    await user.save();

    if (process.env.NODE_ENV !== 'test') {
      await sendOTPEmail(email, otp, purpose);
    }

    return res.status(200).json({ ...generic, otpRemainingToday: limit.remaining });
  } catch (err) {
    console.error('[RESEND_OTP_ERROR]', err);
    return res.status(200).json(generic);
  }
};

/* =========================================================
   FORGOT PASSWORD
   ========================================================= */
exports.forgotPassword = async (req, res) => {
  const generic = { message: 'If that email exists, a reset code has been sent.' };
  try {
    const email = String(req.body.email || '').toLowerCase().trim();
    const user = await Schema.findOne({ email }).select('+otpLastSentAt +isActive +otpDailyCount +otpDailyResetAt');

    if (!user || !user.isActive) return res.status(200).json(generic);

    if (user.otpLastSentAt && Date.now() - new Date(user.otpLastSentAt).getTime() < OTP_RESEND_COOLDOWN_MS) {
      return res.status(200).json(generic);
    }

    const limit = checkOtpDailyLimit(user);
    if (!limit.allowed) return res.status(200).json(generic);

    const otp = generateOTP();
    user.otpHash = hashToken(otp);
    user.otpExpiry = new Date(Date.now() + OTP_TTL_MS);
    user.otpPurpose = 'password-reset';
    user.otpAttempts = 0;
    user.otpLastSentAt = new Date();
    incrementOtpDailyCount(user);
    await user.save();

    if (process.env.NODE_ENV !== 'test') {
      await sendOTPEmail(email, otp, 'password-reset');
    }

    return res.status(200).json(generic);
  } catch (err) {
    console.error('[FORGOT_PASSWORD_ERROR]', err);
    return res.status(200).json(generic);
  }
};

/* =========================================================
   VERIFY RESET OTP
   ========================================================= */
exports.verifyResetOTP = async (req, res) => {
  try {
    const email = String(req.body.email || '').toLowerCase().trim();
    const otp = String(req.body.otp || '').trim();

    const user = await Schema.findOne({ email }).select(
      '+otpHash +otpExpiry +otpAttempts +otpPurpose +isActive +resetPasswordToken +resetPasswordExpire'
    );

    if (!user || !user.isActive || !user.otpHash || user.otpPurpose !== 'password-reset') {
      return res.status(400).json({ error: 'Invalid or expired code.' });
    }

    if (new Date(user.otpExpiry).getTime() < Date.now()) {
      user.otpHash = null; user.otpExpiry = null; user.otpPurpose = null; user.otpAttempts = 0;
      await user.save();
      return res.status(400).json({ error: 'Code expired.' });
    }

    const attempts = Number(user.otpAttempts || 0);
    if (attempts >= OTP_MAX_ATTEMPTS) {
      user.otpHash = null; user.otpExpiry = null; user.otpPurpose = null; user.otpAttempts = 0;
      await user.save();
      return res.status(400).json({ error: 'Too many attempts. Request a new code.' });
    }

    if (hashToken(otp) !== user.otpHash) {
      user.otpAttempts = attempts + 1;
      await user.save();
      return res.status(400).json({ error: 'Invalid or expired code.' });
    }

    const resetToken = generateOpaqueToken();
    user.otpHash = null;
    user.otpExpiry = null;
    user.otpPurpose = null;
    user.otpAttempts = 0;
    user.resetPasswordToken = hashToken(resetToken);
    user.resetPasswordExpire = new Date(Date.now() + RESET_TTL_MS);
    await user.save();

    return res.status(200).json({
      message: 'Code verified.',
      resetReady: true,
      resetToken,
      resetExpiresIn: Math.floor(RESET_TTL_MS / 1000),
    });
  } catch (err) {
    console.error('[VERIFY_RESET_OTP_ERROR]', err);
    return res.status(500).json({ error: 'Verification failed.' });
  }
};

/* =========================================================
   RESET PASSWORD — MANUAL DATE CHECK (Fixes CastError)
   ========================================================= */
exports.resetPassword = async (req, res) => {
  const isDev = process.env.NODE_ENV !== 'production';

  try {
    const email = String(req.body.email || '').toLowerCase().trim();
    const resetToken = String(req.body.resetToken || '').trim();
    const newPassword = String(req.body.newPassword || '');

    if (!email || !resetToken || !newPassword) {
      return res.status(400).json({ message: 'Missing required fields. Please request a new reset code.' });
    }

    if (Buffer.byteLength(newPassword, 'utf8') > BCRYPT_MAX_INPUT_BYTES) {
      return res.status(400).json({ message: `Password is too long. Maximum ${BCRYPT_MAX_INPUT_BYTES} bytes.` });
    }

    const tokenHash = hashToken(resetToken);

    // ── Step 1: find matching user (NO $gt HERE) ──────
    let user;
    try {
      user = await Schema.findOne({
        email,
        resetPasswordToken: tokenHash,
        isActive: true,
      }).select('+sessionVersion +resetPasswordExpire');
    } catch (findErr) {
      console.error('[RESET_PASSWORD_FIND_ERROR]', { name: findErr.name, message: findErr.message });
      return res.status(500).json({
        message: 'We could not reach the database. Please try again.',
        ...(isDev && { step: 'find', detail: findErr.message }),
      });
    }

    if (!user) {
      return res.status(400).json({
        message: 'Reset session expired or already used. Please request a new code.',
      });
    }

    // ── Step 1.5: MANUAL EXPIRY CHECK ─────────────────
    if (!user.resetPasswordExpire || new Date(user.resetPasswordExpire).getTime() < Date.now()) {
      return res.status(400).json({
        message: 'Reset session expired. Please request a new code.',
      });
    }

    // ── Step 2: hash new password ─────────────────────
    let hashedPassword;
    try {
      hashedPassword = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
      if (typeof hashedPassword !== 'string' || hashedPassword.length < 20) {
        throw new Error('Hash returned invalid value');
      }
    } catch (hashErr) {
      console.error('[RESET_PASSWORD_HASH_ERROR]', { name: hashErr.name, message: hashErr.message });
      return res.status(500).json({
        message: 'Could not secure the new password. Please try again.',
        ...(isDev && { step: 'hash', detail: hashErr.message }),
      });
    }

    // ── Step 3: atomic update ─────────────────────────
    let updateResult;
    try {
      updateResult = await Schema.updateOne(
        { _id: user._id, resetPasswordToken: tokenHash },
        {
          $set: {
            password: hashedPassword,
            passwordChangedAt: new Date(),
            lastPasswordResetAt: new Date(),
            isVerified: true,
            failedLoginAttempts: 0,
            lockUntil: null,
            resetPasswordToken: null,
            resetPasswordExpire: null,
            otpHash: null,
            otpExpiry: null,
            otpPurpose: null,
            otpAttempts: 0,
            otpLastSentAt: null,
            sessionVersion: Number(user.sessionVersion || 0) + 1,
          },
          $addToSet: { authMethods: 'password' },
        },
        { runValidators: false }
      );
    } catch (updateErr) {
      console.error('[RESET_PASSWORD_UPDATE_ERROR]', {
        name: updateErr.name,
        message: updateErr.message,
        code: updateErr.code,
        email,
      });
      return res.status(500).json({
        message: 'Could not save the new password. Please try again.',
        ...(isDev && { step: 'update', detail: updateErr.message, code: updateErr.code }),
      });
    }

    if (!updateResult || updateResult.matchedCount === 0) {
      return res.status(400).json({
        message: 'Reset session expired. Please request a new code.',
      });
    }

    // ── Step 4: security notification ─────────────────
    if (process.env.NODE_ENV !== 'test') {
      sendSecurityEmail(
        user.email,
        'SomeshaKakuma password changed',
        'Your password was successfully reset. All existing sessions have been invalidated.\n\nIf you did not make this change, contact support immediately.'
      ).catch((e) => console.warn('[RESET_PASSWORD_EMAIL_WARN]', e.message));
    }

    return res.status(200).json({ message: 'Password updated. Please log in again.' });
  } catch (err) {
    console.error('[RESET_PASSWORD_ERROR]', { name: err.name, message: err.message, stack: err.stack });
    return res.status(500).json({
      message: 'Something went wrong while resetting your password. Please try again.',
      ...(isDev && { step: 'unknown', detail: err.message }),
    });
  }
};

/* =========================================================
   CHANGE PASSWORD (authenticated)
   ========================================================= */
exports.changePassword = async (req, res) => {
  try {
    const currentPassword = String(req.body.currentPassword || '');
    const newPassword = String(req.body.newPassword || '');

    const user = await Schema.findById(req.user._id).select('+password +sessionVersion +authMethods');
    if (!user || !user.isActive) return res.status(400).json({ message: 'Account not available.' });

    if (!user.password) {
      return res.status(400).json({
        message: 'This account uses social sign-in only. Set a password via the reset flow.',
      });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) return res.status(400).json({ message: 'Current password is incorrect.' });

    user.password = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    user.passwordChangedAt = new Date();
    user.sessionVersion = Number(user.sessionVersion || 0) + 1;
    await user.save();

    return res.status(200).json({ message: 'Password changed. Please log in again.' });
  } catch (err) {
    console.error('[CHANGE_PASSWORD_ERROR]', err);
    return res.status(500).json({ message: 'Password change failed.' });
  }
};

/* =========================================================
   LOGOUT
   ========================================================= */
exports.logout = async (req, res) => {
  try {
    if (req.user?._id) {
      const user = await Schema.findById(req.user._id).select('+sessionVersion');
      if (user) {
        user.sessionVersion = Number(user.sessionVersion || 0) + 1;
        await user.save();
      }
    }
  } catch (_) { /* always succeed */ }
  return res.status(200).json({ message: 'Successfully logged out.' });
};

/* =========================================================
   CURRENT USER
   ========================================================= */
exports.getCurrentUser = (req, res) => {
  return res.status(200).json({ authenticated: true, user: sanitizeUser(req.user) });
};

/* =========================================================
   ACTIVITY HEARTBEAT
   ========================================================= */
exports.activityHeartbeat = async (req, res) => {
  try {
    const now = new Date();
    const user = await Schema.findById(req.user._id);
    if (!user) return res.status(401).json({ message: 'Not authorized.' });

    let elapsedMs = 0;
    if (user.lastSeenAt) {
      elapsedMs = Math.min(Math.max(now.getTime() - new Date(user.lastSeenAt).getTime(), 0), 30000);
    }
    user.lastSeenAt = now;
    if (!user.firstSeenAt) user.firstSeenAt = now;
    if (!user.lastVisitAt) user.lastVisitAt = now;
    user.totalTimeSeconds = Number(user.totalTimeSeconds || 0) + Math.floor(elapsedMs / 1000);
    await user.save();

    return res.status(200).json({ serverTime: now.toISOString(), totalTimeSeconds: user.totalTimeSeconds });
  } catch (err) {
    return res.status(500).json({ message: 'Heartbeat failed.' });
  }
};

/* =========================================================
   SYSTEM-ADMIN: USER MANAGEMENT
   ========================================================= */
exports.getAdminUsers = async (_req, res) => {
  try {
    const users = await Schema.find()
      .select('-password -otpHash -resetPasswordToken')
      .sort({ createdAt: -1 })
      .lean();
    return res.status(200).json({ users: users.map(sanitizeUser), serverTime: new Date().toISOString() });
  } catch (err) {
    console.error('[ADMIN_USERS_ERROR]', err);
    return res.status(500).json({ message: 'Failed to fetch users.' });
  }
};

exports.updateUserRole = async (req, res) => {
  try {
    const { id } = req.params;
    const requested = String(req.body.role || '').toLowerCase().trim();

    if (!ALL_ROLES.includes(requested)) {
      return res.status(400).json({ message: 'Invalid role.' });
    }

    const user = await Schema.findById(id).select('+sessionVersion');
    if (!user) return res.status(404).json({ message: 'User not found.' });

    if (String(user._id) === String(req.user._id) &&
        user.role === 'system-admin' && requested !== 'system-admin') {
      return res.status(400).json({ message: 'Cannot demote yourself from system-admin.' });
    }

    const previous = user.role;
    user.role = requested;
    user.sessionVersion = Number(user.sessionVersion || 0) + 1;
    await user.save();

    return res.status(200).json({
      message: `Role updated from '${previous}' to '${requested}'. User must log in again.`,
      user: sanitizeUser(user),
    });
  } catch (err) {
    console.error('[UPDATE_ROLE_ERROR]', err);
    return res.status(500).json({ message: 'Role update failed.' });
  }
};

exports.updateUserStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const isActive = Boolean(req.body.isActive);

    const user = await Schema.findById(id).select('+sessionVersion');
    if (!user) return res.status(404).json({ message: 'User not found.' });

    if (user.role === 'system-admin' && !isActive) {
      return res.status(400).json({ message: 'Cannot deactivate a system-admin.' });
    }

    user.isActive = isActive;
    user.sessionVersion = Number(user.sessionVersion || 0) + 1;
    await user.save();

    return res.status(200).json({ message: `Account ${isActive ? 'activated' : 'deactivated'}.` });
  } catch (err) {
    console.error('[UPDATE_STATUS_ERROR]', err);
    return res.status(500).json({ message: 'Status update failed.' });
  }
};

exports.revokeUserSessions = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await Schema.findById(id).select('+sessionVersion');
    if (!user) return res.status(404).json({ message: 'User not found.' });

    user.sessionVersion = Number(user.sessionVersion || 0) + 1;
    await user.save();

    return res.status(200).json({ message: 'All sessions revoked.' });
  } catch (err) {
    console.error('[REVOKE_SESSIONS_ERROR]', err);
    return res.status(500).json({ message: 'Session revocation failed.' });
  }
};