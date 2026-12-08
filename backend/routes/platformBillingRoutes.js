const express = require('express');
const rateLimit = require('express-rate-limit');
const controller = require('../controllers/platformBillingController');

const router = express.Router();
const skipLimitsInTests = () => process.env.NODE_ENV === 'test';
const purchaseLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: skipLimitsInTests,
  message: { message: 'Too many purchase attempts. Please try again later.' },
});
const statusLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: skipLimitsInTests,
  message: { message: 'Too many status checks. Please try again later.' },
});

router.get('/pricing', controller.getPublicPricing);
router.post('/purchases', purchaseLimiter, controller.createPublicPurchase);
router.get('/purchases/:id/status', statusLimiter, controller.getPublicPurchaseStatus);
router.post('/donations', purchaseLimiter, controller.createPublicDonation);
router.get('/donations/:id/status', statusLimiter, controller.getPublicDonationStatus);

module.exports = router;
