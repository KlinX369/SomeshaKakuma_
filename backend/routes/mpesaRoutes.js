const express = require('express');
const router = express.Router();
const c = require('../controllers/mpesaController');
const { protect } = require('../middleware/authMiddleware');

// Safaricom posts here — must NOT require auth
router.post('/callback', c.callback);

// Everything else requires the student to be authenticated
router.post('/stkpush', protect, c.stkPush);
router.get('/status/:checkoutRequestId', protect, c.getStatus);
router.post('/simulate-success/:checkoutRequestId', protect, c.simulateSuccess);

module.exports = router;