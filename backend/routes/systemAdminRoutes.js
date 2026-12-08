const express = require('express');
const router = express.Router();
const systemAdminController = require('../controllers/systemAdminDashboardController');
const billingController = require('../controllers/platformBillingController');
const { protect, authorize } = require('../middleware/authMiddleware');
const courseController = require('../controllers/individualLearningController');
const { upload: courseUpload } = require('../middleware/courseMaterialUpload');

router.use(protect, authorize('system-admin'));

router.get('/stats', systemAdminController.getDashboardStats);
router.get('/organizations', systemAdminController.getOrganizations);
router.post('/organizations', systemAdminController.createOrganization);
router.get('/schools', systemAdminController.getSchools);
router.post('/schools', systemAdminController.createSchool);

router.get('/platform-pricing', billingController.getPricing);
router.put('/platform-pricing', billingController.updatePricing);
router.get('/platform-purchases', billingController.getPurchases);
router.post('/platform-purchases/manual', billingController.createManualPurchase);
router.patch('/platform-purchases/:id/verify-payment', billingController.verifyManualPayment);
router.post('/platform-purchases/:id/approve', billingController.approvePurchase);
router.post('/platform-purchases/:id/resend-invitation', billingController.resendInvitation);

router.get('/platform-finance', billingController.getFinanceOverview);
router.post('/platform-donations', billingController.recordDonation);
router.patch('/platform-donations/:id/verify', billingController.reconcileDonation);
router.get('/platform-licenses', billingController.getTenantLicenses);
router.patch('/platform-licenses/:tenantType/:tenantId/freeze', billingController.freezeTenant);
router.post('/platform-licenses/:tenantType/:tenantId/renew', billingController.renewTenantLicense);
router.post('/platform-withdrawals', billingController.requestWithdrawal);
router.patch('/platform-withdrawals/:id/paid', billingController.markWithdrawalPaid);
router.patch('/platform-withdrawals/:id/reject', billingController.rejectWithdrawal);

router.get('/courses', courseController.listAdminCourses);
router.post('/courses', courseController.createCourse);
router.patch('/courses/:courseId', courseController.updateCourse);
router.post('/courses/:courseId/lessons', (req, res, next) => courseUpload.single('file')(req, res, (error) => {
  if (!error) return next();
  return res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({
    message: error.message || 'Invalid course upload.',
  });
}), courseController.createLesson);
router.patch('/courses/:courseId/lessons/:lessonId', courseController.updateLesson);
router.delete('/courses/:courseId/lessons/:lessonId', courseController.deleteLesson);
router.post('/courses/:courseId/assignments', courseController.createAssignment);
router.patch('/courses/:courseId/assignments/:assignmentId', courseController.updateAssignment);
router.delete('/courses/:courseId/assignments/:assignmentId', courseController.deleteAssignment);
router.get('/course-submissions', courseController.listSubmissions);
router.patch('/course-submissions/:submissionId/grade', courseController.gradeSubmission);
router.get('/certificate-template', courseController.getCertificateTemplate);
router.put('/certificate-template', courseController.updateCertificateTemplate);

module.exports = router;