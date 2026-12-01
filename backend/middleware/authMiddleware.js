// middleware/authMiddleware.js
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { body, validationResult } = require('express-validator');
const Schema = require('../models/Schema');

const IDLE_SESSION_TIMEOUT_MS = 30 * 60 * 1000;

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
    windowMs: 15 * 60 * 1000,
    max: 8,
    message: { message: 'Too many code attempts. Try again in 15 minutes.' },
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

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (!decoded?.id) return res.status(401).json({ message: 'Not authorized.' });

    const currentUser = await Schema.findById(decoded.id).select(
      '+sessionVersion +isActive +isVerified +passwordChangedAt'
    );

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

    if (currentUser.lastSeenAt &&
        Date.now() - new Date(currentUser.lastSeenAt).getTime() >= IDLE_SESSION_TIMEOUT_MS) {
      currentUser.sessionVersion = Number(currentUser.sessionVersion || 0) + 1;
      await currentUser.save();
      return res.status(401).json({ message: 'Session expired due to inactivity. Please log in again.' });
    }

    req.user = currentUser;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Session expired.' });
    }
    return res.status(401).json({ message: 'Invalid token.' });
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

exports.requireVerified = (req, res, next) => {
  if (!req.user?.isVerified) {
    return res.status(403).json({ message: 'Email verification required.' });
  }
  next();
};