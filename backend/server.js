/* =========================================================
   SOMESHAKAKUMA SERVER
   Express + MongoDB + JWT Auth (email/password + OTP + Google OAuth)
   ========================================================= */

require('dotenv').config();

const express = require('express');
const http = require('http');
const mongoose = require('mongoose');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const helmet = require('helmet');
const compression = require('compression');
const axios = require('axios');
const fs = require('fs');              
const path = require('path');          
const { rateLimit } = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const instructorMaterialsController = require('./controllers/instructorMaterialsController');
const announcementController = require('./controllers/schAdminAnnouncementsController');
const { protect, hasTenantAccess } = require('./middleware/authMiddleware');
const { createGoogleOAuthState, verifyGoogleOAuthState } = require('./services/googleOAuthState');

const authRoutes = require('./routes/authRoutes');
const librarianRoutes = require('./routes/librarianRoutes');
const schAdminRoutes = require('./routes/schAdminRoutes');
const schAdminAnnouncementsRoutes = require('./routes/schAdminAnnouncementsRoutes');
const schAdminAcademicsRoutes = require('./routes/schAdminAcademicsRoutes'); 
const schAdminTemplatesRoutes = require('./routes/schAdminTemplatesRoutes');
const schAdminReportsRoutes = require('./routes/schAdminReportsRoutes');
const orgAdminRoutes = require('./routes/orgAdminRoutes');
const financeRoutes = require('./routes/financeRoutes');
const academicRoutes = require('./routes/academicRoutes');
const instructorRoutes = require('./routes/instructorRoutes'); 
const studentRoutes = require('./routes/studentRoutes');
const uploadRoutes = require('./routes/uploadRoutes'); 
const systemAdminRoutes = require('./routes/systemAdminRoutes');
const platformBillingRoutes = require('./routes/platformBillingRoutes');
const instructorMaterialsRoutes = require('./routes/instructorMaterialsRoutes');
const studentMaterialsRoutes = require('./routes/studentMaterialsRoutes');
const studentMaterialsController = require('./controllers/studentMaterialsController');
const notificationRoutes = require('./routes/notifications');
const mpesaRoutes = require('./routes/mpesaRoutes');
const studentFeesRoutes = require('./routes/studentFeesRoutes');
const Staff = require('./models/Schema');
const aiRoutes = require('./routes/aiRoutes');   // NEW (AI assistant)
const communicationsRoutes = require('./routes/communicationsRoutes');
const documentVerificationRoutes = require('./routes/documentVerificationRoutes');
const individualLearningRoutes = require('./routes/individualLearningRoutes');
const platformFeedbackRoutes = require('./routes/platformFeedbackRoutes');
const ChatConversation = require('./models/ChatConversation');
const { assertConversationAccess } = require('./services/classSubjectAccess');
const { startPlatformLicenseReminderScheduler } = require('./services/platformLicenseReminderService');
const { resumePendingJobs: resumeCourseGenerationJobs } = require('./services/platformCourseGenerationService');
const { startEmailOutboxWorker } = require('./services/emailOutboxService');
const { resolveRuntimeUrls } = require('./utils/runtimeUrls');
const listenHttpServer = require('./utils/listenHttpServer');

const app = express();

/* =========================================================
   ENVIRONMENT
   ========================================================= */
const NODE_ENV = process.env.NODE_ENV || 'development';
const IS_PRODUCTION = NODE_ENV === 'production';
let PORT = Number(process.env.PORT || 5000);
const runtimeUrls = resolveRuntimeUrls({
  isProduction: IS_PRODUCTION,
  port: PORT,
  frontendUrl: process.env.FRONTEND_URL,
  frontendUrls: process.env.FRONTEND_URLS,
  backendUrl: process.env.BACKEND_URL,
});
const FRONTEND_URL = runtimeUrls.frontendUrl;
const FRONTEND_URLS = runtimeUrls.frontendUrls;
let BACKEND_URL = runtimeUrls.backendUrl;

function isAllowedFrontendOrigin(origin) {
  const normalized = String(origin).replace(/\/$/, '');
  if (FRONTEND_URLS.includes(normalized)) return true;
  if (IS_PRODUCTION) return false;

  try {
    const url = new URL(normalized);
    return url.protocol === 'http:'
      && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      && Number(url.port) > 0;
  } catch {
    return false;
  }
}

function assertStartupConfiguration() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be set and at least 32 characters long.');
  }
  if (IS_PRODUCTION && FRONTEND_URLS.some((u) => !u.startsWith('https://'))) {
    throw new Error('All production FRONTEND_URLS must use HTTPS.');
  }
  if (IS_PRODUCTION && !BACKEND_URL.startsWith('https://')) {
    throw new Error('BACKEND_URL must use HTTPS in production.');
  }
}
assertStartupConfiguration();

/* =========================================================
   STARTUP DIAGNOSTICS
   ========================================================= */
function logStartupDiagnostics() {
  const present = (n) => (process.env[n] ? 'set' : 'MISSING');

  console.log('\n=====================================================');
  console.log(' SomeshaKakuma startup diagnostics');
  console.log('=====================================================');
  console.log(`  NODE_ENV        : ${NODE_ENV}`);
  console.log(`  PORT            : ${PORT}`);
  console.log(`  FRONTEND_URL    : ${FRONTEND_URL}`);
  console.log(`  FRONTEND_URLS   : ${FRONTEND_URLS.join(', ')}`);
  console.log(`  BACKEND_URL     : ${BACKEND_URL}`);
  console.log('\n  --- Email (OTP dispatch) ---');
  console.log(`    BREVO_API_KEY     : ${present('BREVO_API_KEY')}`);
  console.log(`    BREVO_SENDER_EMAIL: ${present('BREVO_SENDER_EMAIL')}`);
  console.log(`    BREVO_SENDER_NAME : ${present('BREVO_SENDER_NAME')}`);
  console.log(`    SUPPORT_EMAIL      : ${present('SUPPORT_EMAIL')}`);
  console.log('\n  --- OAuth (Google only) ---');
  console.log(`    GOOGLE_CLIENT_ID     : ${present('GOOGLE_CLIENT_ID')}`);
  console.log(`    GOOGLE_CLIENT_SECRET : ${present('GOOGLE_CLIENT_SECRET')}`);
  console.log(`    callback             : ${BACKEND_URL}/auth/google/callback`);
  console.log('\n  --- Admin ---');
  console.log(`    ADMIN_BOOTSTRAP_EMAIL : ${present('ADMIN_BOOTSTRAP_EMAIL')}`);
  console.log('=====================================================\n');
}

/* =========================================================
   MIDDLEWARE
   ========================================================= */
if (IS_PRODUCTION) app.set('trust proxy', 1);
app.disable('x-powered-by');

const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

app.use((req, res, next) => {
  req.id = crypto.randomBytes(8).toString('hex');
  res.setHeader('X-Request-Id', req.id);
  next();
});

app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    if (isAllowedFrontendOrigin(origin)) return callback(null, true);
    return callback(new Error('CORS origin not allowed.'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Reset-Token', 'X-Purchase-Token', 'X-Donation-Token', 'X-Request-Id'],
  exposedHeaders: ['X-Request-Id'],
  optionsSuccessStatus: 204,
}));

app.use(helmet({
  strictTransportSecurity: IS_PRODUCTION,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}));

app.use(compression());
app.use(express.json({ limit: '4mb' }));
app.use(express.urlencoded({ extended: false, limit: '4mb' }));
app.use(cookieParser());

const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many requests. Please slow down.' },
});
app.use('/api', globalLimiter);

const oauthLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many authentication requests.' },
});

/* =========================================================
   API ROUTES
   ========================================================= */
app.use('/uploads/materials', protect, instructorMaterialsController.downloadMaterialFile);
app.get(
  '/uploads/assignment_submit/:schoolId/:fileName',
  protect,
  studentMaterialsController.downloadAssignmentFile
);
app.get(
  '/uploads/assignment_submit/:schoolId/:studentId/:fileName',
  protect,
  studentMaterialsController.downloadAssignmentFile
);
app.use('/uploads', (req, res, next) => {
  let decodedPath = req.path;
  try {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const decoded = decodeURIComponent(decodedPath);
      if (decoded === decodedPath) break;
      decodedPath = decoded;
    }
  } catch (_error) {
    return res.status(404).end();
  }
  const normalizedPath = path.posix.normalize(decodedPath.replace(/\\/g, '/')).toLowerCase();
  if (/\.(?:html?|xhtml|svg|js|mjs|cjs|css|xml|json)$/i.test(normalizedPath)) {
    return res.status(404).end();
  }
  if (normalizedPath === '/materials' || normalizedPath.startsWith('/materials/')) {
    return res.status(404).end();
  }
  if (normalizedPath === '/assignment_submit' || normalizedPath.startsWith('/assignment_submit/')) {
    return res.status(404).end();
  }
  return next();
}, express.static(uploadsDir, {
  setHeaders(res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
  },
}));
app.use('/api/auth', authRoutes);
app.use('/api/librarian', librarianRoutes);
app.use('/api/sch-admin', schAdminRoutes);
app.use('/api/sch-admin/announcements', schAdminAnnouncementsRoutes);
app.use('/api/sch-admin/academics', schAdminAcademicsRoutes); 
app.use('/api/sch-admin/templates', schAdminTemplatesRoutes);
app.use('/api/sch-admin/reports', schAdminReportsRoutes);
app.use('/api/org-admin', orgAdminRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/academic', academicRoutes);
app.use('/api/instructor', instructorRoutes); 
app.use('/api/student', studentRoutes);
app.use('/api/upload', uploadRoutes);                            // FIXED: was '/api/uploads' — matches frontend
app.use('/api/system-admin', systemAdminRoutes);
app.use('/api/platform-billing', platformBillingRoutes);
app.use('/api/instructor-materials', instructorMaterialsRoutes);
app.use('/api/student-materials', studentMaterialsRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/mpesa', mpesaRoutes);
app.use('/api/student', studentFeesRoutes);
app.use('/api/ai', aiRoutes);                    // NEW (AI assistant)
app.use('/api/communications', communicationsRoutes);
app.use('/api/document-verification', documentVerificationRoutes);
app.use('/api/individual-learning', individualLearningRoutes);
app.use('/api/platform-feedback', platformFeedbackRoutes);

/* =========================================================
   GOOGLE OAUTH
   ========================================================= */
const GOOGLE_CONFIG = {
  clientId: process.env.GOOGLE_CLIENT_ID,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
  userInfoUrl: 'https://www.googleapis.com/oauth2/v2/userinfo',
  scope: 'openid email profile',
  redirectUri: `${BACKEND_URL}/auth/google/callback`,
};

function redirectToOAuthError(res, reason) {
  const safe = encodeURIComponent(String(reason).slice(0, 100));
  return res.redirect(`${FRONTEND_URL}/login?error=${safe}`);
}

const GOOGLE_OAUTH_STATE_COOKIE = 'sk_google_oauth_state';
const GOOGLE_OAUTH_STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: IS_PRODUCTION,
  sameSite: 'lax',
  path: '/auth/google/callback',
};

async function handleGoogleCallback(res, profile) {
  try {
    const email = String(profile.email || '').toLowerCase().trim();
    if (!email) return redirectToOAuthError(res, 'google_email_missing');
    if (profile.emailVerified !== true) return redirectToOAuthError(res, 'google_email_unverified');

    let user = await Staff.findOne({ email });
    const isBootstrap =
      String(process.env.ADMIN_BOOTSTRAP_EMAIL || '').toLowerCase().trim() === email;

    if (!user) {
      user = new Staff({
        email,
        name: profile.name || email.split('@')[0],
        avatar: profile.avatar || '',
        role: isBootstrap ? 'system-admin' : 'individual',
        isVerified: true,
        isActive: true,
        authMethods: ['google'],
        firstSeenAt: new Date(),
      });
    } else {
      if (!user.isActive) return redirectToOAuthError(res, 'account_disabled');
      const methods = Array.isArray(user.authMethods) ? user.authMethods : [];
      if (!methods.includes('google')) methods.push('google');
      user.authMethods = methods;
      user.isVerified = true;
      if (isBootstrap && user.role !== 'system-admin') user.role = 'system-admin';
    }

    const now = new Date();
    user.lastLoginAt = now;
    user.lastVisitAt = now;
    user.lastSeenAt = now;
    user.loginCount = Number(user.loginCount || 0) + 1;
    user.sessionVersion = Number(user.sessionVersion || 0) + 1;
    await user.save();

    const token = jwt.sign(
      { id: String(user._id), role: user.role, sv: user.sessionVersion },
      process.env.JWT_SECRET,
      { expiresIn: '12h' }
    );

    const params = new URLSearchParams({
      oauth: 'success',
      token,
      id: String(user._id),
      email: user.email,
      name: user.name || '',
      role: user.role,
    });
    return res.redirect(`${FRONTEND_URL}/login#${params.toString()}`);
  } catch (err) {
    console.error('[google callback]', err);
    return redirectToOAuthError(res, 'google_callback_failed');
  }
}

app.get('/auth/google', oauthLimiter, (req, res) => {
  if (!GOOGLE_CONFIG.clientId || !GOOGLE_CONFIG.clientSecret) {
    return res.redirect(`${FRONTEND_URL}/login?error=google_not_configured`);
  }
  const state = createGoogleOAuthState(process.env.JWT_SECRET);
  res.cookie(GOOGLE_OAUTH_STATE_COOKIE, state, {
    ...GOOGLE_OAUTH_STATE_COOKIE_OPTIONS,
    maxAge: 10 * 60 * 1000,
  });
  const params = new URLSearchParams({
    client_id: GOOGLE_CONFIG.clientId,
    redirect_uri: GOOGLE_CONFIG.redirectUri,
    response_type: 'code',
    scope: GOOGLE_CONFIG.scope,
    access_type: 'offline',
    prompt: 'select_account',
    state,
  });
  return res.redirect(`${GOOGLE_CONFIG.authorizeUrl}?${params.toString()}`);
});

app.get('/auth/google/callback', async (req, res) => {
  const stateCookie = req.cookies?.[GOOGLE_OAUTH_STATE_COOKIE];
  res.clearCookie(GOOGLE_OAUTH_STATE_COOKIE, GOOGLE_OAUTH_STATE_COOKIE_OPTIONS);
  try {
    const { code, state } = req.query;
    if (
      typeof code !== 'string'
      || !verifyGoogleOAuthState(state, stateCookie, process.env.JWT_SECRET)
    ) {
      return redirectToOAuthError(res, 'google_invalid_state');
    }

    const tokenRes = await axios.post(
      GOOGLE_CONFIG.tokenUrl,
      new URLSearchParams({
        code: String(code),
        client_id: GOOGLE_CONFIG.clientId,
        client_secret: GOOGLE_CONFIG.clientSecret,
        redirect_uri: GOOGLE_CONFIG.redirectUri,
        grant_type: 'authorization_code',
      }),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 15000 }
    );

    const accessToken = tokenRes.data?.access_token;
    if (!accessToken) return redirectToOAuthError(res, 'google_token_failed');

    const userRes = await axios.get(GOOGLE_CONFIG.userInfoUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 15000,
    });

    const u = userRes.data || {};
    return handleGoogleCallback(res, {
      email: u.email,
      name: u.name || u.given_name,
      avatar: u.picture,
      emailVerified: u.verified_email === true,
    });
  } catch (err) {
    console.error('[google oauth]', err.message);
    return redirectToOAuthError(res, 'google_auth_failed');
  }
});

/* =========================================================
   HEALTH
   ========================================================= */
app.get('/', (req, res) => {
  res.status(200).json({
    message: 'SomeshaKakuma API is running.',
    status: 'online',
    requestId: req.id,
  });
});

/* =========================================================
   404 + ERROR HANDLERS
   ========================================================= */
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found', requestId: req.id });
});

app.use((err, req, res, next) => {
  if (err?.message === 'CORS origin not allowed.') {
    return res.status(403).json({ message: 'Origin not allowed.', requestId: req.id });
  }
  console.error(`[GLOBAL_ERROR ${req.id}]`, err?.stack || err?.message || err);
  if (res.headersSent) return next(err);
  return res.status(err?.statusCode || 500).json({
    error: 'Server Error',
    message: IS_PRODUCTION ? 'Something went wrong.' : err.message,
    requestId: req.id,
  });
});

/* =========================================================
   DATABASE + START
   ========================================================= */
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: (origin, callback) => callback(null, !origin || isAllowedFrontendOrigin(origin)),
    credentials: true,
  },
  allowRequest(req, callback) {
    const origin = req.headers.origin;
    callback(null, !origin || isAllowedFrontendOrigin(origin));
  },
});
app.set('io', io);

io.use(async (socket, next) => {
  try {
    const token = String(socket.handshake.auth?.token || '');
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (!decoded?.id) return next(new Error('Authentication required.'));
    const user = await Staff.findById(decoded.id).select(
      '+sessionVersion +isActive +isVerified +passwordChangedAt'
    );
    if (
      !user ||
      !user.isActive ||
      !user.isVerified ||
      (decoded.sv !== undefined && Number(decoded.sv) !== Number(user.sessionVersion || 0))
    ) return next(new Error('Session expired.'));
    if (user.passwordChangedAt && decoded.iat &&
        decoded.iat < Math.floor(new Date(user.passwordChangedAt).getTime() / 1000)) {
      return next(new Error('Session expired.'));
    }
    if (user.lastSeenAt && Date.now() - new Date(user.lastSeenAt).getTime() >= 30 * 60 * 1000) {
      return next(new Error('Session expired due to inactivity.'));
    }
    if (!await hasTenantAccess(user)) {
      return next(new Error('Institution or organization access is temporarily frozen.'));
    }
    socket.data.user = user;
    return next();
  } catch (_error) {
    return next(new Error('Authentication required.'));
  }
});

io.on('connection', (socket) => {
  socket.on('conversation:join', async (payload, acknowledge) => {
    try {
      const conversationId = String(payload?.conversationId || '');
      if (!mongoose.isValidObjectId(conversationId)) throw new Error('Conversation not found.');
      const conversation = await ChatConversation.findOne({
        _id: conversationId,
        schoolId: socket.data.user.schoolId,
      }).lean();
      await assertConversationAccess(socket.data.user, conversation);
      socket.join(`conversation:${conversation._id}`);
      if (typeof acknowledge === 'function') acknowledge({ ok: true });
    } catch (error) {
      if (typeof acknowledge === 'function') acknowledge({ ok: false, message: error.message });
    }
  });
  socket.on('conversation:leave', (payload) => {
    const conversationId = String(payload?.conversationId || '');
    if (mongoose.isValidObjectId(conversationId)) socket.leave(`conversation:${conversationId}`);
  });
});

async function connectDB() {
  mongoose.set('strictQuery', true);
  mongoose.set('sanitizeFilter', true);
  
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 15000,
      connectTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      maxPoolSize: 20,
      minPoolSize: 2,
      heartbeatFrequencyMS: 10000,
      autoIndex: process.env.NODE_ENV !== 'production',
      family: 4,
      retryWrites: true,
    });
    console.log(`[Database] MongoDB connected: ${conn.connection.host}`);
  } catch (err) {
    console.error('\n[Database] Connection failed:', err.message);
    throw err;
  }
}

async function startServer() {
  await connectDB();
  await resumeCourseGenerationJobs();
  startEmailOutboxWorker();
  announcementController.startScheduler();
  startPlatformLicenseReminderScheduler();
  const preferredPort = PORT;
  PORT = await listenHttpServer(httpServer, preferredPort, { allowFallback: !IS_PRODUCTION });
  BACKEND_URL = resolveRuntimeUrls({
    isProduction: IS_PRODUCTION,
    port: PORT,
    frontendUrl: process.env.FRONTEND_URL,
    frontendUrls: process.env.FRONTEND_URLS,
    backendUrl: process.env.BACKEND_URL,
  }).backendUrl;
  GOOGLE_CONFIG.redirectUri = `${BACKEND_URL}/auth/google/callback`;
  if (PORT !== preferredPort) {
    console.warn(`[Server] Port ${preferredPort} is occupied; using port ${PORT}.`);
    console.warn(`[Server] Set VITE_LOCAL_BACKEND_URL=http://localhost:${PORT} in the frontend dev environment to connect to this instance.`);
  }
  logStartupDiagnostics();
  console.log(`[Server] SomeshaKakuma API running in ${NODE_ENV} on port ${PORT}`);
  console.log(`[Server] Frontend: ${FRONTEND_URL}`);
  console.log(`[Server] Backend: ${BACKEND_URL}`);
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error(`[Startup] ${error.message}`);
    process.exit(1);
  });
}

module.exports = app;
module.exports.startServer = startServer;