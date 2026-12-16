// controllers/authController.js
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Schema = require('../models/Schema');
const TrustedDevice = require('../models/TrustedDevice');
const { enqueueEmail } = require('../services/emailOutboxService');

/* =========================================================
   CONSTANTS
   ========================================================= */
const OTP_TTL_MS              = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS        = 10;
const OTP_RESEND_COOLDOWN_MS  = 60 * 1000;
const OTP_HOURLY_LIMIT        = 10;
const OTP_HOURLY_WINDOW_MS    = 60 * 60 * 1000;
const LOGIN_MAX_FAILURES      = 10;
const LOGIN_LOCK_MS           = 15 * 60 * 1000;
const RESET_TTL_MS            = 15 * 60 * 1000;
const BCRYPT_ROUNDS           = 12;
const BCRYPT_MAX_INPUT_BYTES  = 72;
const TRUSTED_DEVICE_COOKIE = 'sk_trusted_device';
const TRUSTED_DEVICE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_MAX_AGE_SECONDS = 12 * 60 * 60;
const SESSION_IDLE_TIMEOUT_OPTIONS = [10, 15, 30];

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
    bio: user.bio || '',
    phone: user.phone || '',
    location: user.location || '',
    role: user.role,
    department: user.department || 'Unassigned',
    avatar: user.avatar || user.photoUrl || '',
    photoUrl: user.photoUrl || user.avatar || '',
    isVerified: Boolean(user.isVerified),
    isActive: Boolean(user.isActive),
    safeguardingOfficer: Boolean(user.safeguardingOfficer),
    dashboardTourCompletedAt: user.dashboardTourCompletedAt || null,
    dashboardTourSeenAt: user.dashboardTourSeenAt || user.dashboardTourCompletedAt || null,
    // NEW: enrollment + placement (needed by frontend gate and dashboards)
    hasCompletedEnrollment: Boolean(user.hasCompletedEnrollment),
    classId: user.classId ? String(user.classId) : null,
    streamId: user.streamId ? String(user.streamId) : null,
    sessionIdleTimeoutMinutes: SESSION_IDLE_TIMEOUT_OPTIONS.includes(Number(user.sessionIdleTimeoutMinutes))
      ? Number(user.sessionIdleTimeoutMinutes)
      : 30,
  };
}
exports.sanitizeUser = sanitizeUser;

function setTrustedDeviceCookie(res, token) {
  res.cookie(TRUSTED_DEVICE_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: '/',
    maxAge: TRUSTED_DEVICE_TTL_MS,
  });
}

function clearTrustedDeviceCookie(res) {
  res.clearCookie(TRUSTED_DEVICE_COOKIE, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: '/',
  });
}

function createAuthToken(user) {
  return jwt.sign(
    { id: String(user._id), role: user.role, sv: user.sessionVersion },
    process.env.JWT_SECRET,
    { expiresIn: SESSION_MAX_AGE_SECONDS }
  );
}

function updateLoginMetadata(user) {
  const now = new Date();
  user.lastLoginAt = now;
  user.lastVisitAt = now;
  user.lastSeenAt = now;
  user.loginCount = Number(user.loginCount || 0) + 1;
  if (!user.firstSeenAt) user.firstSeenAt = now;
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  user.sessionVersion = Number(user.sessionVersion || 0) + 1;
}

async function trustCurrentDevice(req, res, user) {
  const token = generateOpaqueToken();
  const now = new Date();
  const activeDevices = await TrustedDevice.find({
    userId: user._id,
    expiresAt: mongoose.trusted({ $gt: now }),
  })
    .sort({ lastUsedAt: -1 })
    .select('_id')
    .lean();
  const expiredIds = activeDevices.slice(9).map((device) => device._id);
  if (expiredIds.length) {
    await TrustedDevice.deleteMany({ _id: mongoose.trusted({ $in: expiredIds }) });
  }

  await TrustedDevice.create({
    userId: user._id,
    tokenHash: hashToken(token),
    deviceName: getClientUA(req),
    lastUsedAt: now,
    expiresAt: new Date(now.getTime() + TRUSTED_DEVICE_TTL_MS),
  });
  setTrustedDeviceCookie(res, token);
}

async function findTrustedDevice(req, user) {
  const token = req.cookies?.[TRUSTED_DEVICE_COOKIE];
  if (!token) return null;
  return TrustedDevice.findOne({
    userId: user._id,
    tokenHash: hashToken(token),
    expiresAt: mongoose.trusted({ $gt: new Date() }),
  });
}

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

async function reserveOtpHourlySlot(userId, now = new Date()) {
  const cutoff = new Date(now.getTime() - OTP_HOURLY_WINDOW_MS);
  const resetWindow = await Schema.updateOne(
    {
      _id: userId,
      $or: [
        { otpHourlyWindowStartedAt: mongoose.trusted({ $exists: false }) },
        { otpHourlyWindowStartedAt: null },
        { otpHourlyWindowStartedAt: mongoose.trusted({ $lte: cutoff }) },
      ],
    },
    { $set: { otpHourlyWindowStartedAt: now, otpHourlyCount: 1 } }
  );
  if (resetWindow.matchedCount === 1) {
    return {
      allowed: true,
      remaining: OTP_HOURLY_LIMIT - 1,
      resetAt: new Date(now.getTime() + OTP_HOURLY_WINDOW_MS),
    };
  }

  const incrementWindow = await Schema.updateOne(
    {
      _id: userId,
      otpHourlyWindowStartedAt: mongoose.trusted({ $gt: cutoff }),
      $or: [
        { otpHourlyCount: mongoose.trusted({ $lt: OTP_HOURLY_LIMIT }) },
        { otpHourlyCount: mongoose.trusted({ $exists: false }) },
      ],
    },
    { $inc: { otpHourlyCount: 1 } }
  );
  if (incrementWindow.matchedCount === 1) {
    return { allowed: true, remaining: null, resetAt: null };
  }

  const user = await Schema.findById(userId)
    .select('+otpHourlyCount +otpHourlyWindowStartedAt')
    .lean();
  const windowStartedAt = user?.otpHourlyWindowStartedAt
    ? new Date(user.otpHourlyWindowStartedAt)
    : now;
  return {
    allowed: false,
    remaining: 0,
    resetAt: new Date(windowStartedAt.getTime() + OTP_HOURLY_WINDOW_MS),
  };
}
exports.reserveOtpHourlySlot = reserveOtpHourlySlot;

/* =========================================================
   REGISTER
   ========================================================= */
exports.registerStaff = async (req, res) => {
  try {
    const email = String(req.body.email || '').toLowerCase().trim();
    const password = String(req.body.password || '');
    const name = String(req.body.name || 'New User').trim().slice(0, 120);

    const existing = await Schema.findOne({ email }).select('_id').lean();
    if (existing) {
      return res.status(400).json({ message: 'Unable to register with these credentials.' });
    }

    const role = isSystemAdminBootstrap(email) ? 'system-admin' : 'individual';
    const hashedPassword = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const otp = generateOTP();
    const otpExpiry = new Date(Date.now() + OTP_TTL_MS);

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
      otpExpiry,
      otpPurpose: 'authentication',
      otpAttempts: 0,
      otpLastSentAt: new Date(),
      otpHourlyCount: 1,
      otpHourlyWindowStartedAt: new Date(),
      firstSeenAt: new Date(),
    });

    await user.save();

    try {
      await enqueueEmail({
        recipient: email,
        template: 'authentication',
        payload: { otp },
        expiresAt: otpExpiry,
      });
    } catch (queueError) {
      console.error('[REGISTER_EMAIL_QUEUE_ERROR]', queueError.message);
      user.otpHash = null;
      user.otpExpiry = null;
      user.otpPurpose = null;
      user.otpAttempts = 0;
      user.otpLastSentAt = null;
      user.otpHourlyCount = 0;
      user.otpHourlyWindowStartedAt = null;
      try {
        await user.save();
      } catch (cleanupError) {
        console.error('[REGISTER_OTP_CLEANUP_ERROR]', cleanupError.message);
      }
      return res.status(503).json({
        message: 'Your account was created, but the verification code could not be queued. Please sign in to request a new code.',
        requiresOTP: true,
        email,
      });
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
      '+password +failedLoginAttempts +lockUntil +isActive +isVerified +sessionVersion +otpLastSentAt'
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
          void enqueueEmail({
            recipient: user.email,
            template: 'security',
            subject: 'SomeshaKakuma: account temporarily locked',
            message: `Too many failed login attempts from IP ${ip}. Your account has been locked for 15 minutes.\n\nIf this was not you, please reset your password immediately.`,
          }).catch((error) => console.error('[AUTH_SECURITY_EMAIL_QUEUE_ERROR]', error.message));
        }
      }
      await user.save();
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    // ── NEW: students authenticate with username + password only (no OTP) ──
    // Auto-generated student usernames aren't deliverable email addresses,
    // so OTP-by-email cannot work for them. Skip OTP for the student role.
    if (user.role === 'student') {
      updateLoginMetadata(user);
      await user.save();

      return res.status(200).json({
        message: 'Authentication successful.',
        token: createAuthToken(user),
        user: sanitizeUser(user),
      });
    }

    const trustedDevice = await findTrustedDevice(req, user);
    if (trustedDevice) {
      trustedDevice.lastUsedAt = new Date();
      trustedDevice.expiresAt = new Date(Date.now() + TRUSTED_DEVICE_TTL_MS);
      trustedDevice.deviceName = getClientUA(req);
      await trustedDevice.save();
      updateLoginMetadata(user);
      await user.save();
      setTrustedDeviceCookie(res, req.cookies[TRUSTED_DEVICE_COOKIE]);
      return res.status(200).json({
        message: 'Authentication successful.',
        token: createAuthToken(user),
        user: sanitizeUser(user),
      });
    }

    if (user.otpLastSentAt && Date.now() - new Date(user.otpLastSentAt).getTime() < OTP_RESEND_COOLDOWN_MS) {
      return res.status(429).json({ message: 'Please wait before requesting another code.' });
    }

    const limit = await reserveOtpHourlySlot(user._id);
    if (!limit.allowed) {
      const resetAtISO = limit.resetAt.toISOString();
      return res.status(429).json({
        message: `You have reached the hourly OTP limit (${OTP_HOURLY_LIMIT}). Please try again after ${resetAtISO}.`,
        resetAt: resetAtISO,
      });
    }

    if (isSystemAdminBootstrap(user.email) && user.role !== 'system-admin') {
      user.role = 'system-admin';
    }

    const otp = generateOTP();
    const otpExpiry = new Date(Date.now() + OTP_TTL_MS);
    user.otpHash = hashToken(otp);
    user.otpExpiry = otpExpiry;
    user.otpPurpose = 'authentication';
    user.otpAttempts = 0;
    user.otpLastSentAt = new Date();
    user.failedLoginAttempts = 0;
    user.lockUntil = null;

    await user.save();

    try {
      await enqueueEmail({
        recipient: user.email,
        template: 'authentication',
        payload: { otp },
        expiresAt: otpExpiry,
      });
    } catch (emailErr) {
      console.error('[LOGIN_EMAIL_QUEUE_ERROR]', emailErr.message);
      user.otpHash = null;
      user.otpExpiry = null;
      user.otpPurpose = null;
      user.otpAttempts = 0;
      user.otpLastSentAt = null;
      await user.save();
      return res.status(503).json({
        message: 'Your password is correct, but we could not send the verification email. Please try again later.',
        requiresOTP: true,
        emailDeliveryFailed: true,
        email: user.email,
      });
    }

    return res.status(200).json({
      message: 'Credentials verified. OTP sent to email.',
      requiresOTP: true,
      email: user.email,
      otpRemainingThisHour: limit.remaining,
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
    updateLoginMetadata(user);
    await user.save();

    if (req.body.trustDevice === true && user.role !== 'student') {
      await trustCurrentDevice(req, res, user);
    }

    return res.status(200).json({
      message: 'Authentication successful.',
      token: createAuthToken(user),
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

    const user = await Schema.findOne({ email }).select('+otpLastSentAt +isActive');
    if (!user || !user.isActive) return res.status(200).json(generic);

    if (user.otpLastSentAt && Date.now() - new Date(user.otpLastSentAt).getTime() < OTP_RESEND_COOLDOWN_MS) {
      return res.status(429).json({ message: 'Please wait before requesting another code.' });
    }

    const limit = await reserveOtpHourlySlot(user._id);
    if (!limit.allowed) {
      return res.status(429).json({
        message: `Hourly OTP limit reached (${OTP_HOURLY_LIMIT}). Try again after ${limit.resetAt.toISOString()}.`,
        resetAt: limit.resetAt.toISOString(),
      });
    }

    const otp = generateOTP();
    const otpExpiry = new Date(Date.now() + OTP_TTL_MS);
    user.otpHash = hashToken(otp);
    user.otpExpiry = otpExpiry;
    user.otpPurpose = purpose;
    user.otpAttempts = 0;
    user.otpLastSentAt = new Date();
    await user.save();

    try {
      await enqueueEmail({
        recipient: email,
        template: purpose,
        payload: { otp },
        expiresAt: otpExpiry,
      });
    } catch (emailErr) {
      console.error('[RESEND_OTP_QUEUE_ERROR]', emailErr.message);
      user.otpHash = null;
      user.otpExpiry = null;
      user.otpPurpose = null;
      user.otpAttempts = 0;
      user.otpLastSentAt = null;
      await user.save();
      return res.status(200).json(generic);
    }

    return res.status(200).json({ ...generic, otpRemainingThisHour: limit.remaining });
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
    const user = await Schema.findOne({ email }).select('+otpLastSentAt +isActive');

    if (!user || !user.isActive) return res.status(200).json(generic);

    if (user.otpLastSentAt && Date.now() - new Date(user.otpLastSentAt).getTime() < OTP_RESEND_COOLDOWN_MS) {
      return res.status(200).json(generic);
    }

    const limit = await reserveOtpHourlySlot(user._id);
    if (!limit.allowed) return res.status(200).json(generic);

    const otp = generateOTP();
    const otpExpiry = new Date(Date.now() + OTP_TTL_MS);
    user.otpHash = hashToken(otp);
    user.otpExpiry = otpExpiry;
    user.otpPurpose = 'password-reset';
    user.otpAttempts = 0;
    user.otpLastSentAt = new Date();
    await user.save();

    try {
      await enqueueEmail({
        recipient: email,
        template: 'password-reset',
        payload: { otp },
        expiresAt: otpExpiry,
      });
    } catch (emailErr) {
      console.error('[FORGOT_PASSWORD_QUEUE_ERROR]', emailErr.message);
      user.otpHash = null;
      user.otpExpiry = null;
      user.otpPurpose = null;
      user.otpAttempts = 0;
      user.otpLastSentAt = null;
      await user.save();
      return res.status(200).json(generic);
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
        {
          _id: user._id,
          resetPasswordToken: tokenHash,
          resetPasswordExpire: mongoose.trusted({ $gt: new Date() }),
        },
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
      void enqueueEmail({
        recipient: user.email,
        template: 'security',
        subject: 'SomeshaKakuma password changed',
        message: 'Your password was successfully reset. All existing sessions have been invalidated.\n\nIf you did not make this change, contact support immediately.',
      }).catch((error) => console.error('[RESET_PASSWORD_EMAIL_QUEUE_ERROR]', error.message));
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

exports.acceptInvite = async (req, res) => {
  const token = String(req.body?.token || '').trim();
  const newPassword = String(req.body?.newPassword || '');
  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return res.status(400).json({ message: 'This invitation is invalid or has expired.' });
  }
  if (
    !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,128}$/.test(newPassword)
    || Buffer.byteLength(newPassword, 'utf8') > BCRYPT_MAX_INPUT_BYTES
  ) {
    return res.status(400).json({
      message: `Password must be 12-128 characters with upper, lower, number and symbol, and no more than ${BCRYPT_MAX_INPUT_BYTES} UTF-8 bytes.`,
    });
  }

  try {
    const tokenHash = hashToken(token);
    const user = await Schema.findOne({
      invitationTokenHash: tokenHash,
      invitationExpiresAt: mongoose.trusted({ $gt: new Date() }),
      $or: [
        {
          role: mongoose.trusted({ $in: ['org-admin', 'sch-admin'] }),
          isActive: false,
        },
        { role: 'student', isActive: true },
      ],
    }).select('+invitationTokenHash +invitationExpiresAt +sessionVersion');
    if (
      !user
      || !user.invitationExpiresAt
      || new Date(user.invitationExpiresAt).getTime() <= Date.now()
    ) {
      return res.status(400).json({ message: 'This invitation is invalid or has expired.' });
    }

    const password = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    const result = await Schema.updateOne(
      {
        _id: user._id,
        invitationTokenHash: tokenHash,
        invitationExpiresAt: mongoose.trusted({ $gt: new Date() }),
        $or: [
          {
            role: mongoose.trusted({ $in: ['org-admin', 'sch-admin'] }),
            isActive: false,
          },
          { role: 'student', isActive: true },
        ],
      },
      {
        $set: {
          password,
          isActive: true,
          isVerified: true,
          invitationTokenHash: null,
          invitationExpiresAt: null,
          passwordChangedAt: new Date(),
          sessionVersion: Number(user.sessionVersion || 0) + 1,
        },
        $addToSet: { authMethods: 'password' },
      },
      { runValidators: false }
    );
    if (result.modifiedCount !== 1) {
      return res.status(400).json({ message: 'This invitation is invalid or has expired.' });
    }
    return res.status(200).json({ message: 'Password set. You can now sign in to your account.' });
  } catch (error) {
    console.error('[ACCEPT_INVITATION_ERROR]', error);
    return res.status(500).json({ message: 'Unable to activate this account. Please try again.' });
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
  } catch (error) {
    console.error('[LOGOUT_ERROR]', error);
    clearTrustedDeviceCookie(res);
    return res.status(503).json({ message: 'Could not invalidate the session. Please try again.' });
  }
  clearTrustedDeviceCookie(res);
  return res.status(200).json({ message: 'Successfully logged out.' });
};

/* =========================================================
   CURRENT USER
   ========================================================= */
exports.getCurrentUser = (req, res) => {
  return res.status(200).json({ authenticated: true, user: sanitizeUser(req.user) });
};

exports.startDashboardTour = async (req, res) => {
  try {
    const seenAt = new Date();
    const claimed = await Schema.findOneAndUpdate(
      {
        _id: req.user._id,
        isActive: true,
        dashboardTourSeenAt: null,
        dashboardTourCompletedAt: null,
      },
      { $set: { dashboardTourSeenAt: seenAt } },
      { new: true }
    ).select('_id dashboardTourSeenAt').lean();

    if (claimed) {
      return res.status(200).json({ started: true, dashboardTourSeenAt: claimed.dashboardTourSeenAt });
    }

    const user = await Schema.findById(req.user._id)
      .select('_id isActive dashboardTourSeenAt dashboardTourCompletedAt')
      .lean();
    if (!user || !user.isActive) return res.status(401).json({ message: 'Account not available.' });
    return res.status(200).json({
      started: false,
      dashboardTourSeenAt: user.dashboardTourSeenAt || user.dashboardTourCompletedAt || null,
    });
  } catch (error) {
    console.error('[DASHBOARD_TOUR_START_ERROR]', error);
    return res.status(500).json({ message: 'Could not save your dashboard tour preference.' });
  }
};

exports.completeDashboardTour = async (req, res) => {
  try {
    const user = await Schema.findById(req.user._id);
    if (!user || !user.isActive) return res.status(401).json({ message: 'Account not available.' });

    if (!user.dashboardTourSeenAt || !user.dashboardTourCompletedAt) {
      const completedAt = user.dashboardTourCompletedAt || new Date();
      user.dashboardTourSeenAt = user.dashboardTourSeenAt || completedAt;
      user.dashboardTourCompletedAt = completedAt;
      await user.save();
    }

    return res.status(200).json({
      message: 'Dashboard tour preference saved.',
      dashboardTourCompletedAt: user.dashboardTourCompletedAt,
    });
  } catch (error) {
    console.error('[DASHBOARD_TOUR_PREFERENCE_ERROR]', error);
    return res.status(500).json({ message: 'Could not save your dashboard tour preference.' });
  }
};

exports.updateProfile = async (req, res) => {
  const fields = ['name', 'bio', 'phone', 'location'];
  const providedFields = fields.filter((field) => Object.prototype.hasOwnProperty.call(req.body || {}, field));
  if (!providedFields.length) {
    return res.status(400).json({ message: 'Provide at least one profile field to update.' });
  }
  if (providedFields.some((field) => typeof req.body[field] !== 'string')) {
    return res.status(400).json({ message: 'Profile fields must be text.' });
  }

  const limits = { name: 120, bio: 500, phone: 30, location: 100 };
  for (const field of providedFields) {
    if (req.body[field].trim().length > limits[field]) {
      return res.status(400).json({ message: `${field} cannot exceed ${limits[field]} characters.` });
    }
  }
  if (Object.prototype.hasOwnProperty.call(req.body, 'name') && !req.body.name.trim()) {
    return res.status(400).json({ message: 'Name cannot be empty.' });
  }

  try {
    const user = await Schema.findById(req.user._id);
    if (!user || !user.isActive) return res.status(401).json({ message: 'Account not available.' });
    for (const field of providedFields) user[field] = req.body[field].trim();
    await user.save();
    return res.status(200).json({
      message: 'Profile updated.',
      user: sanitizeUser(user),
    });
  } catch (error) {
    console.error('[PROFILE_UPDATE_ERROR]', error);
    return res.status(500).json({ message: 'Could not update your profile.' });
  }
};

exports.updateSessionPreferences = async (req, res) => {
  const minutes = Number(req.body?.sessionIdleTimeoutMinutes);
  if (!SESSION_IDLE_TIMEOUT_OPTIONS.includes(minutes)) {
    return res.status(400).json({
      message: `Choose an inactivity timeout of ${SESSION_IDLE_TIMEOUT_OPTIONS.join(', ')} minutes.`,
    });
  }
  try {
    const user = await Schema.findById(req.user._id);
    if (!user || !user.isActive) return res.status(401).json({ message: 'Account not available.' });
    user.sessionIdleTimeoutMinutes = minutes;
    await user.save();
    return res.status(200).json({
      message: 'Session timeout preference saved.',
      user: sanitizeUser(user),
    });
  } catch (error) {
    console.error('[SESSION_PREFERENCE_ERROR]', error);
    return res.status(500).json({ message: 'Could not save your session preference.' });
  }
};

exports.listTrustedDevices = async (req, res) => {
  try {
    const devices = await TrustedDevice.find({
      userId: req.user._id,
      expiresAt: mongoose.trusted({ $gt: new Date() }),
    }).sort({ lastUsedAt: -1 }).select('deviceName createdAt lastUsedAt expiresAt').lean();
    return res.status(200).json({ devices });
  } catch (error) {
    console.error('[TRUSTED_DEVICES_LIST_ERROR]', error);
    return res.status(500).json({ message: 'Could not load trusted devices.' });
  }
};

exports.revokeTrustedDevice = async (req, res) => {
  try {
    const device = await TrustedDevice.findOneAndDelete({
      _id: req.params.id,
      userId: req.user._id,
    }).select('+tokenHash');
    if (!device) return res.status(404).json({ message: 'Trusted device not found.' });
    const currentToken = req.cookies?.[TRUSTED_DEVICE_COOKIE];
    if (currentToken && hashToken(currentToken) === device.tokenHash) clearTrustedDeviceCookie(res);
    return res.status(200).json({ message: 'Trusted device revoked.' });
  } catch (error) {
    console.error('[TRUSTED_DEVICE_REVOKE_ERROR]', error);
    return res.status(500).json({ message: 'Could not revoke trusted device.' });
  }
};

/* =========================================================
   ACTIVITY HEARTBEAT
   ========================================================= */
exports.activityHeartbeat = async (req, res) => {
  try {
    const now = new Date();
    let elapsedMs = 0;
    if (req.user.lastSeenAt) {
      elapsedMs = Math.min(Math.max(now.getTime() - new Date(req.user.lastSeenAt).getTime(), 0), 30000);
    }
    const secondsElapsed = Math.floor(elapsedMs / 1000);
    await Schema.updateOne(
      { _id: req.user._id },
      {
        $set: {
          lastSeenAt: now,
          lastVisitAt: now,
          firstSeenAt: req.user.firstSeenAt || now,
        },
        ...(secondsElapsed ? { $inc: { totalTimeSeconds: secondsElapsed } } : {}),
      }
    );
    const totalTimeSeconds = Number(req.user.totalTimeSeconds || 0) + secondsElapsed;
    return res.status(200).json({ serverTime: now.toISOString(), totalTimeSeconds });
  } catch (err) {
    return res.status(500).json({ message: 'Heartbeat failed.' });
  }
};

/* =========================================================
   SYSTEM-ADMIN: USER MANAGEMENT
   ========================================================= */
const TENANT_ADMIN_ROLES = ['sch-admin', 'org-admin'];

exports.getAdminUsers = async (_req, res) => {
  try {
    const users = await Schema.find({ role: mongoose.trusted({ $in: TENANT_ADMIN_ROLES }) })
      .select('name email role department orgName avatar photoUrl isVerified isActive schoolId orgId lastSeenAt lastVisitAt firstSeenAt totalTimeSeconds loginCount createdAt')
      .populate('schoolId', 'name code')
      .populate('orgId', 'name orgName')
      .sort({ createdAt: -1 })
      .lean();
    return res.status(200).json({
      users: users.map((user) => ({
        ...sanitizeUser(user),
        schoolId: user.schoolId?._id ? String(user.schoolId._id) : null,
        organizationId: user.orgId?._id ? String(user.orgId._id) : null,
        tenantName: user.role === 'org-admin'
          ? user.orgName || user.name || ''
          : user.schoolId?.name || '',
        tenantCode: user.schoolId?.code || '',
        lastSeenAt: user.lastSeenAt || null,
        lastVisitAt: user.lastVisitAt || null,
        firstSeenAt: user.firstSeenAt || null,
        totalTimeSeconds: Number(user.totalTimeSeconds || 0),
        loginCount: Number(user.loginCount || 0),
      })),
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[ADMIN_USERS_ERROR]', err);
    return res.status(500).json({ message: 'Failed to fetch users.' });
  }
};

exports.updateUserRole = async (req, res) => {
  try {
    const { id } = req.params;
    const requested = String(req.body.role || '').toLowerCase().trim();

    if (!TENANT_ADMIN_ROLES.includes(requested)) {
      return res.status(400).json({ message: 'Only institution and organization administrator roles are managed here.' });
    }

    const user = await Schema.findOne({
      _id: id,
      role: mongoose.trusted({ $in: TENANT_ADMIN_ROLES }),
    }).select('+sessionVersion');
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (requested !== user.role) {
      return res.status(400).json({ message: 'Tenant administrator roles are assigned during provisioning and cannot be changed here.' });
    }
    return res.status(200).json({ message: 'The tenant administrator role is unchanged.', user: sanitizeUser(user) });
  } catch (err) {
    console.error('[UPDATE_ROLE_ERROR]', err);
    return res.status(500).json({ message: 'Role update failed.' });
  }
};

exports.updateUserStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const isActive = Boolean(req.body.isActive);

    const user = await Schema.findOne({
      _id: id,
      role: mongoose.trusted({ $in: TENANT_ADMIN_ROLES }),
    }).select('+sessionVersion');
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (typeof req.body?.isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive must be a boolean.' });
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
    const user = await Schema.findOne({
      _id: id,
      role: mongoose.trusted({ $in: TENANT_ADMIN_ROLES }),
    }).select('+sessionVersion');
    if (!user) return res.status(404).json({ message: 'User not found.' });

    user.sessionVersion = Number(user.sessionVersion || 0) + 1;
    await user.save();

    return res.status(200).json({ message: 'All sessions revoked.' });
  } catch (err) {
    console.error('[REVOKE_SESSIONS_ERROR]', err);
    return res.status(500).json({ message: 'Session revocation failed.' });
  }
};