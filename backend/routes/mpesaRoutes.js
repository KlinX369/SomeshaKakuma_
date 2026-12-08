const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const c = require('../controllers/mpesaController');
const { protect } = require('../middleware/authMiddleware');
const stkPushLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { message: 'Too many payment attempts. Try again in 15 minutes.' },
});

// Safaricom posts here — must NOT require auth
router.post('/callback', c.callback);

// Everything else requires the student to be authenticated
router.post('/stkpush', stkPushLimiter, protect, c.stkPush);
router.get('/status/:checkoutRequestId', protect, c.getStatus);
router.post('/simulate-success/:checkoutRequestId', protect, c.simulateSuccess);

module.exports = router;