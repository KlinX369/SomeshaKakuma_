const express = require('express');
const router = express.Router();
const c = require('../controllers/schAdminFinanceController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('sch-admin', 'system-admin'));

// Fee structures
router.get('/fee-structures', c.listFeeStructures);
router.post('/fee-structures', c.upsertFeeStructure);
router.patch('/fee-structures/:id', c.updateFeeStructure);
router.delete('/fee-structures/:id', c.deleteFeeStructure);

// Overview / leaderboard / students
router.get('/overview', c.getOverview);
router.get('/leaderboard', c.getLeaderboard);
router.get('/students', c.listStudents);
router.get('/students/:studentId/statement', c.getStudentStatement);

// Receipts
router.get('/payments/:paymentId/receipt', c.getPaymentReceipt);
router.post('/payments/:paymentId/verification', c.issuePaymentReceiptVerification);
router.post('/statements/dispatch', c.dispatchArrearsStatement);

module.exports = router;