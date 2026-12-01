const express = require('express');
const router = express.Router();
const financeController = require('../controllers/financeController');
const financeModulesController = require('../controllers/financeModulesController');
const { protect, authorize } = require('../middleware/authMiddleware');

// Scoped to Finance Officers, Sch-Admins, and System Admins
router.use(protect, authorize('finance', 'sch-admin', 'system-admin'));

router.get('/stats', financeController.getFinanceStats);
router.get('/transactions', financeController.getTransactions);
router.get('/charts', financeController.getChartData);
router.post('/transactions', financeController.recordTransaction);
router.get('/settings', financeModulesController.getFinanceSettings);
router.patch('/settings', financeModulesController.updateFinanceSettings);
router.get('/payroll/staff', financeModulesController.listPayrollStaff);
router.get('/payroll', financeModulesController.listPayrollRecords);
router.post('/payroll', financeModulesController.createPayrollRecord);
router.patch('/payroll/:id/status', financeModulesController.updatePayrollStatus);
router.get('/invoices/options', financeModulesController.getInvoiceOptions);
router.get('/invoices', financeModulesController.listInvoices);
router.post('/invoices/generate', financeModulesController.generateInvoices);

module.exports = router;