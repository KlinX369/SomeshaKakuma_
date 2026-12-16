// routes/authRoutes.js
const express = require('express');
const crypto = require('crypto');           // ← NEW
const router = express.Router();
const profileAvatarController = require('../controllers/profileAvatarController');
const { avatarUpload } = require('../middleware/upload');

const {
  registerStaff, loginStaff, verifyOTP, resendOTP,
  forgotPassword, verifyResetOTP, resetPassword, acceptInvite, changePassword,
  logout, getCurrentUser, startDashboardTour, completeDashboardTour, activityHeartbeat,
  updateProfile, updateSessionPreferences, listTrustedDevices, revokeTrustedDevice,
  getAdminUsers, updateUserRole, updateUserStatus, revokeUserSessions,
} = require('../controllers/authController');

const {
  protect, authorize, requireVerified,
  rateLimiters, sanitizeInput,
  validateRegistration, validateLogin, validateEmailOnly, validateOTP,
  validatePasswordChange, validateResetPassword, handleValidationErrors,
} = require('../middleware/authMiddleware');

/* =========================================================
   CSRF BOOTSTRAP
   ---------------------------------------------------------
   The frontend (src/auth/authApi.js) fetches this token
   before every state-changing request. Auth here uses
   Bearer JWTs, which the browser never sends automatically,
   so CSRF attacks are structurally impossible — the token
   is a placeholder that satisfies the frontend contract and
   future-proofs against cookie-based auth migration.
   ========================================================= */
router.get('/csrf', (req, res) => {
  res.status(200).json({ csrfToken: crypto.randomBytes(32).toString('hex') });
});

/* =========================================================
   GLOBAL SANITIZATION
   ========================================================= */
router.use(sanitizeInput);

/* =========================================================
   PUBLIC AUTH
   ========================================================= */
router.post(
  '/register',
  rateLimiters.registerLimiter,
  validateRegistration,
  handleValidationErrors,
  registerStaff
);

router.post(
  '/login',
  rateLimiters.loginLimiter,
  validateLogin,
  handleValidationErrors,
  loginStaff
);

router.post(
  '/verify-otp',
  rateLimiters.otpLimiter,
  validateOTP,
  handleValidationErrors,
  verifyOTP
);

router.post(
  '/resend-otp',
  rateLimiters.otpLimiter,
  validateEmailOnly,
  handleValidationErrors,
  resendOTP
);

/* =========================================================
   PASSWORD RESET FLOW
   ========================================================= */
router.post(
  '/forgot-password',
  rateLimiters.forgotPasswordLimiter,
  validateEmailOnly,
  handleValidationErrors,
  forgotPassword
);

router.post(
  '/verify-reset-otp',
  rateLimiters.otpLimiter,
  validateOTP,
  handleValidationErrors,
  verifyResetOTP
);

router.post(
  '/reset-password',
  rateLimiters.resetPasswordLimiter,
  validateResetPassword,
  handleValidationErrors,
  resetPassword
);

router.post(
  '/accept-invite',
  rateLimiters.resetPasswordLimiter,
  acceptInvite
);

/* =========================================================
   AUTHENTICATED
   ========================================================= */
router.get('/me', protect, getCurrentUser);
router.post('/dashboard-tour/start', protect, startDashboardTour);
router.post('/dashboard-tour/complete', protect, completeDashboardTour);
router.patch('/profile', protect, updateProfile);
router.post(
  '/avatar',
  protect,
  (req, res, next) => {
    avatarUpload.single('file')(req, res, (error) => {
      if (!error) return next();
      const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : (error.statusCode || 400);
      return res.status(status).json({ message: error.message || 'Profile photo upload failed.' });
    });
  },
  profileAvatarController.updateProfileAvatar
);
router.post('/logout', protect, logout);
router.patch('/session-preferences', protect, updateSessionPreferences);
router.get('/trusted-devices', protect, listTrustedDevices);
router.delete('/trusted-devices/:id', protect, revokeTrustedDevice);

router.post(
  '/change-password',
  rateLimiters.resetPasswordLimiter,
  protect,
  validatePasswordChange,
  handleValidationErrors,
  changePassword
);

router.post(
  '/activity/heartbeat',
  rateLimiters.heartbeatLimiter,
  protect,
  activityHeartbeat
);

/* =========================================================
   SYSTEM-ADMIN USER MANAGEMENT
   ========================================================= */
router.get('/admin/users', protect, authorize('system-admin'), getAdminUsers);
router.patch('/admin/users/:id/role', protect, authorize('system-admin'), updateUserRole);
router.patch('/admin/users/:id/status', protect, authorize('system-admin'), updateUserStatus);
router.post('/admin/users/:id/revoke-sessions', protect, authorize('system-admin'), revokeUserSessions);

/* =========================================================
   PER-ROLE DASHBOARD GATES
   ========================================================= */
const dashboardGate = (path) => (req, res) =>
  res.json({ role: req.user.role, dashboard: path });

router.get('/dashboard/finance',      protect, requireVerified, authorize('finance', 'system-admin'),      dashboardGate('/finance/dashboard'));
router.get('/dashboard/instructor',   protect, requireVerified, authorize('instructor', 'system-admin'),   dashboardGate('/instructor/dashboard'));
router.get('/dashboard/sch-admin',    protect, requireVerified, authorize('sch-admin', 'system-admin'),    dashboardGate('/sch-admin/dashboard'));
router.get('/dashboard/librarian',    protect, requireVerified, authorize('librarian', 'system-admin'),    dashboardGate('/librarian/dashboard'));
router.get('/dashboard/org-admin',    protect, requireVerified, authorize('org-admin', 'system-admin'),    dashboardGate('/admin/dashboard'));
router.get('/dashboard/student',      protect, requireVerified, authorize('student', 'system-admin'),      dashboardGate('/student/dashboard'));
router.get('/dashboard/system-admin', protect, requireVerified, authorize('system-admin'),                 dashboardGate('/system-admin/dashboard'));
router.get('/dashboard/academic',     protect, requireVerified, authorize('academic', 'system-admin'),     dashboardGate('/academic/dashboard'));

module.exports = router;