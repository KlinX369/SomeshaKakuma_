const express = require('express');
const router = express.Router();
const financeController = require('../controllers/financeController');
const { protect, authorize } = require('../middleware/authMiddleware');

// Scoped to Finance Officers, Sch-Admins, and System Admins
router.use(protect, authorize('finance', 'sch-admin', 'system-admin'));

router.get('/stats', financeController.getFinanceStats);
router.get('/transactions', financeController.getTransactions);
router.get('/charts', financeController.getChartData);
router.post('/transactions', financeController.recordTransaction);

module.exports = router;