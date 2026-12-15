const express = require('express');
const router = express.Router();
const schAdminController = require('../controllers/schAdminController');
const schoolSettingsController = require('../controllers/schoolSettingsController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { imageUpload } = require('../middleware/upload');
const { upload: studentImportUpload } = require('../middleware/studentImportUpload');

router.use(protect, authorize('sch-admin', 'system-admin'));

router.get('/settings', schoolSettingsController.getSchoolSettings);
router.patch('/settings', schoolSettingsController.updateSchoolSettings);
router.post('/settings/logo', (req, res, next) => {
  imageUpload.single('file')(req, res, (error) => {
    if (!error) return next();
    const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : (error.statusCode || 400);
    return res.status(status).json({ message: error.message || 'School logo upload failed.' });
  });
}, schoolSettingsController.uploadSchoolLogo);
router.get('/stats', schAdminController.getDashboardStats);
router.get('/users', schAdminController.getSchoolUsers);
router.post('/users', schAdminController.createUser);
const handleStudentImportUpload = (req, res, next) => studentImportUpload.single('file')(req, res, (error) => {
  if (!error) return next();
  const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : (error.statusCode || 400);
  return res.status(status).json({ message: error.message || 'User import upload failed.' });
});
router.post('/users/import/preview', handleStudentImportUpload, schAdminController.previewUserImport);
router.post('/users/import', handleStudentImportUpload, schAdminController.importUsers);
router.post('/admins/invitations', schAdminController.inviteSchoolAdmin);
router.patch('/users/:id/role', schAdminController.updateUserRole);
router.patch('/users/:id/status', schAdminController.toggleUserStatus);
router.delete('/users/:id', schAdminController.deleteUser);

// NEW: edit + profile endpoints
router.patch('/users/:id', schAdminController.updateUser);
router.get('/users/:id', schAdminController.getUserProfile);

// Student enrollment
router.post('/students', schAdminController.createStudent);
router.post('/students/:id/resend-invitation', schAdminController.resendStudentInvitation);
router.get('/students/:id/profile', schAdminController.getStudentProfile);
router.patch('/students/:id/subjects', schAdminController.updateStudentSubjects);

// NEW: Instructor profile + teaching management
router.get('/instructors/:id/profile', schAdminController.getInstructorProfile);
router.post('/instructors/:id/teachings', schAdminController.assignInstructorTeaching);
router.delete('/instructors/:id/teachings/:classSubjectId', schAdminController.unassignInstructorTeaching);

module.exports = router;