// middleware/authMiddleware.js
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { body, validationResult } = require('express-validator');
const Schema = require('../models/Schema');
const School = require('../models/School');
const PlatformLicense = require('../models/PlatformLicense');

const DEFAULT_IDLE_SESSION_TIMEOUT_MINUTES = 30;
const SESSION_IDLE_TIMEOUT_OPTIONS = [10, 15, 30];
const SESSION_MAX_AGE_SECONDS = 12 * 60 * 60;
const TENANT_ACCESS_CACHE_TTL_MS = 45 * 1000;
const SCHOOL_TENANT_CACHE_TTL_MS = 5 * 60 * 1000;
const tenantAccessCache = new Map();
const schoolTenantCache = new Map();

/* =========================================================
   RATE LIMITERS
   ========================================================= */
const limiterOpts = {
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: (req) => process.env.NODE_ENV === 'test',
};

exports.rateLimiters = {
  registerLimiter: rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 5,
    message: { message: 'Too many registration attempts. Try again in an hour.' },
    ...limiterOpts,
  }),
  loginLimiter: rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: { message: 'Too many login attempts. Try again in 15 minutes.' },
    ...limiterOpts,
  }),
  otpLimiter: rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 5,
    message: { message: 'Too many OTP requests. Try again in an hour.' },
    ...limiterOpts,
  }),
  forgotPasswordLimiter: rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 3,
    message: { message: 'Too many password reset requests. Try again later.' },
    ...limiterOpts,
  }),
  resetPasswordLimiter: rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: { message: 'Too many password attempts. Try again in 15 minutes.' },
    ...limiterOpts,
  }),
  heartbeatLimiter: rateLimit({
    windowMs: 60 * 1000,
    max: 40,
    message: { message: 'Too many requests.' },
    ...limiterOpts,
  }),
  generalLimiter: rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    message: { message: 'Too many requests. Slow down.' },
    ...limiterOpts,
  }),
};

/* =========================================================
   NoSQL-INJECTION DEFENSE
   Strips keys beginning with $ or containing .
   Compatible with Express 4 & 5 (no req.query mutation).
   ========================================================= */
function deepSanitize(value) {
  if (Array.isArray(value)) return value.map(deepSanitize);
  if (value && typeof value === 'object') {
    const clean = {};
    for (const key of Object.keys(value)) {
      if (key.startsWith('$') || key.includes('.')) continue;
      clean[key] = deepSanitize(value[key]);
    }
    return clean;
  }
  return value;
}

exports.sanitizeInput = (req, _res, next) => {
  if (req.body && typeof req.body === 'object') {
    req.body = deepSanitize(req.body);
  }
  if (req.params && typeof req.params === 'object') {
    try { req.params = deepSanitize(req.params); } catch (_) { /* read-only in some versions */ }
  }
  if (req.query && typeof req.query === 'object') {
    try {
      const cleaned = deepSanitize(req.query);
      for (const k of Object.keys(req.query)) delete req.query[k];
      Object.assign(req.query, cleaned);
    } catch (_) { /* ignore read-only */ }
  }
  next();
};

/* =========================================================
   VALIDATORS
   ========================================================= */
const strongPassword = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/;

exports.validateRegistration = [
  body('email').isEmail().withMessage('Valid email required').normalizeEmail(),
  body('password').matches(strongPassword)
    .withMessage('Password must be 8-128 chars with upper, lower, digit and symbol.'),
  body('name').optional().trim().isLength({ max: 120 }),
];

exports.validateLogin = [
  body('email').isEmail().withMessage('Valid email required').normalizeEmail(),
  body('password').isString().isLength({ min: 1, max: 128 }),
];

exports.validateEmailOnly = [
  body('email').isEmail().withMessage('Valid email required').normalizeEmail(),
];

exports.validateOTP = [
  body('email').isEmail().normalizeEmail(),
  body('otp').isString().isLength({ min: 6, max: 6 }).isNumeric(),
];

exports.validatePasswordChange = [
  body('currentPassword').isString().isLength({ min: 1, max: 128 }),
  body('newPassword').matches(strongPassword)
    .withMessage('New password must be 8-128 chars with upper, lower, digit and symbol.'),
];

exports.validateResetPassword = [
  body('email').isEmail().normalizeEmail(),
  body('resetToken').isString().isLength({ min: 20 }),
  body('newPassword').matches(strongPassword)
    .withMessage('New password must be 8-128 chars with upper, lower, digit and symbol.'),
];

exports.handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      message: 'Validation failed.',
      errors: errors.array().map((e) => ({ field: e.path, message: e.msg })),
    });
  }
  next();
};

/* =========================================================
   AUTHENTICATION
   ========================================================= */
exports.protect = async (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');

  let token = null;
  const authHeader = req.header('Authorization') || req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }

  if (!token) {
    return res.status(401).json({ message: 'Not authorized.' });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Session expired.' });
    }
    return res.status(401).json({ message: 'Invalid token.' });
  }
  if (!decoded?.id) return res.status(401).json({ message: 'Not authorized.' });
  if (!decoded.iat || Date.now() - decoded.iat * 1000 >= SESSION_MAX_AGE_SECONDS * 1000) {
    return res.status(401).json({ message: 'Session reached its maximum lifetime. Please log in again.' });
  }

  try {
    const currentUser = await Schema.findById(decoded.id).select(
      '_id email name role department schoolId orgId avatar photoUrl bio phone location sessionIdleTimeoutMinutes lastSeenAt lastVisitAt firstSeenAt totalTimeSeconds sessionVersion isActive isVerified passwordChangedAt dashboardTourSeenAt dashboardTourCompletedAt'
    ).lean();

    if (!currentUser) return res.status(401).json({ message: 'Not authorized.' });
    if (!currentUser.isActive) return res.status(401).json({ message: 'Account deactivated.' });
    if (!currentUser.isVerified) return res.status(401).json({ message: 'Email not verified.' });

    // Session version invalidation
    if (decoded.sv !== undefined &&
        Number(decoded.sv) !== Number(currentUser.sessionVersion || 0)) {
      return res.status(401).json({ message: 'Session expired. Please log in again.' });
    }

    // Password-change invalidation
    if (currentUser.passwordChangedAt && decoded.iat) {
      const changedAt = Math.floor(new Date(currentUser.passwordChangedAt).getTime() / 1000);
      if (decoded.iat < changedAt) {
        return res.status(401).json({ message: 'Password changed. Please log in again.' });
      }
    }

    const timeoutMinutes = SESSION_IDLE_TIMEOUT_OPTIONS.includes(Number(currentUser.sessionIdleTimeoutMinutes))
      ? Number(currentUser.sessionIdleTimeoutMinutes)
      : DEFAULT_IDLE_SESSION_TIMEOUT_MINUTES;
    if (currentUser.lastSeenAt &&
        Date.now() - new Date(currentUser.lastSeenAt).getTime() >= timeoutMinutes * 60 * 1000) {
      await Schema.updateOne(
        { _id: currentUser._id },
        { $inc: { sessionVersion: 1 } }
      );
      return res.status(401).json({ message: 'Session expired due to inactivity. Please log in again.' });
    }

    let tenantAccess;
    try {
      tenantAccess = await exports.hasTenantAccess(currentUser);
    } catch (licenseError) {
      console.error('[TENANT_LICENSE_CHECK]', licenseError);
      return res.status(503).json({ message: 'Tenant access status is temporarily unavailable.' });
    }
    if (!tenantAccess) {
      return res.status(403).json({
        code: 'TENANT_ACCESS_FROZEN',
        message: 'This institution or organization is temporarily frozen. Contact the System Administrator.',
      });
    }

    req.user = currentUser;
    next();
  } catch (err) {
    console.error('[AUTHENTICATION_DATABASE_ERROR]', err);
    return res.status(503).json({ message: 'Authentication services are temporarily unavailable.' });
  }
};

/* =========================================================
   RBAC
   ========================================================= */
exports.authorize = (...allowedRoles) => {
  const set = new Set(allowedRoles);
  return (req, res, next) => {
    if (!req.user || !set.has(req.user.role)) {
      return res.status(403).json({
        message: `Forbidden: role '${req.user?.role || 'guest'}' not permitted.`,
      });
    }
    next();
  };
};

exports.hasTenantAccess = async (user) => {
  if (!user || user.role === 'system-admin') return true;

  let tenantType;
  let tenantId;
  if (user.role === 'org-admin') {
    tenantType = 'organization';
    tenantId = user._id;
  } else if (user.schoolId) {
    const schoolKey = String(user.schoolId);
    let schoolMapping = schoolTenantCache.get(schoolKey);
    if (!schoolMapping || schoolMapping.expiresAt <= Date.now()) {
      const school = await School.findById(user.schoolId).select('_id orgId').lean();
      if (!school) return true;
      schoolMapping = {
        tenantType: school.orgId ? 'organization' : 'institution',
        tenantId: school.orgId || school._id,
        expiresAt: Date.now() + SCHOOL_TENANT_CACHE_TTL_MS,
      };
      schoolTenantCache.set(schoolKey, schoolMapping);
    }
    tenantType = schoolMapping.tenantType;
    tenantId = schoolMapping.tenantId;
  } else if (user.orgId) {
    tenantType = 'organization';
    tenantId = user.orgId;
  } else {
    return true;
  }

  const tenantKey = `${tenantType}:${String(tenantId)}`;
  const cached = tenantAccessCache.get(tenantKey);
  if (cached && cached.expiresAt > Date.now()) return cached.allowed;

  const license = await PlatformLicense.findOne({ tenantType, tenantId })
    .select('status')
    .lean();
  const allowed = !license || license.status !== 'frozen';
  tenantAccessCache.set(tenantKey, { allowed, expiresAt: Date.now() + TENANT_ACCESS_CACHE_TTL_MS });
  return allowed;
};

exports.invalidateTenantAccessCache = (tenantType, tenantId) => {
  if (tenantType && tenantId) {
    tenantAccessCache.delete(`${tenantType}:${String(tenantId)}`);
  } else {
    tenantAccessCache.clear();
  }
};

exports.requireVerified = (req, res, next) => {
  if (!req.user?.isVerified) {
    return res.status(403).json({ message: 'Email verification required.' });
  }
  next();
};