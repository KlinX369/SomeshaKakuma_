const express = require('express');
const router = express.Router();
const systemAdminController = require('../controllers/systemAdminDashboardController');
const billingController = require('../controllers/platformBillingController');
const { protect, authorize } = require('../middleware/authMiddleware');
const courseController = require('../controllers/individualLearningController');
const { upload: courseUpload } = require('../middleware/courseMaterialUpload');
const courseGenerationController = require('../controllers/courseGenerationController');
const courseManagementController = require('../controllers/platformCourseManagementController');
const { courseThumbnailUpload } = require('../middleware/upload');
const {
  upload: courseGenerationUpload,
  MAX_SOURCE_FILES,
} = require('../middleware/courseGenerationUpload');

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
router.get('/courses/management/overview', courseManagementController.getCourseManagementOverview);
router.get('/courses/learners', courseManagementController.listAllCourseLearners);
router.get('/learners/:learnerId/analytics', courseManagementController.getLearnerPlatformAnalytics);
router.get('/courses/:courseId/analytics', courseManagementController.getCourseAnalytics);
router.get('/courses/:courseId/learners/:learnerId/analytics', courseManagementController.getLearnerCourseAnalytics);
router.get('/courses/:courseId/learners', courseManagementController.listCourseLearners);
router.post('/course-taxonomy-options', courseManagementController.createCourseTaxonomyOption);
router.get('/course-taxonomy-options', courseManagementController.listCourseTaxonomyOptions);
router.patch('/course-taxonomy-options/:optionId', courseManagementController.updateCourseTaxonomyOption);
const handleCourseThumbnailUpload = (req, res, next) => courseThumbnailUpload.single('thumbnail')(req, res, (error) => {
  if (!error) return next();
  const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : (error.statusCode || 400);
  return res.status(status).json({ message: error.message || 'Course thumbnail upload failed.' });
});
router.post('/courses', handleCourseThumbnailUpload, courseController.createCourse);
router.patch('/courses/:courseId', handleCourseThumbnailUpload, courseController.updateCourse);
router.get('/course-generation/capabilities', courseGenerationController.getCapabilities);
router.get('/course-generation/drafts', courseGenerationController.listDrafts);
router.post('/course-generation/drafts', courseGenerationController.ensureGenerationAvailable, (req, res, next) => {
  courseGenerationUpload.array('sources', MAX_SOURCE_FILES)(req, res, (error) => {
    if (!error) return next();
    const status = ['LIMIT_FILE_SIZE', 'LIMIT_FILE_COUNT'].includes(error.code) ? 413 : 400;
    return res.status(status).json({ message: error.message || 'Invalid course source upload.' });
  });
}, courseGenerationController.createDraft);
router.get('/course-generation/drafts/:draftId', courseGenerationController.getDraft);
router.get('/course-generation/drafts/:draftId/sources/:sourceId', courseGenerationController.getSource);
router.patch('/course-generation/drafts/:draftId/outline', courseGenerationController.updateOutline);
router.patch('/course-generation/drafts/:draftId/pages/:globalPage', courseGenerationController.updateSourcePage);
router.post('/course-generation/drafts/:draftId/rebuild-outline', courseGenerationController.rebuildOutline);
router.post('/course-generation/drafts/:draftId/generate', courseGenerationController.generateContent);
router.patch('/course-generation/drafts/:draftId/content', courseGenerationController.updateGeneratedContent);
router.post('/course-generation/drafts/:draftId/retry-analysis', courseGenerationController.retryAnalysis);
router.post('/course-generation/drafts/:draftId/commit', courseGenerationController.commitDraft);
router.delete('/course-generation/drafts/:draftId/sources/:sourceId', courseGenerationController.deleteSource);
router.delete('/course-generation/drafts/:draftId', courseGenerationController.deleteDraft);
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