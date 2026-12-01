const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/schAdminTemplatesController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('sch-admin', 'system-admin'));

router.get('/report-card', ctrl.getTemplate);
router.put('/report-card', ctrl.saveTemplate);

module.exports = router;