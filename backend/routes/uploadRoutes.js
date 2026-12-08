
const express = require('express');
const fs = require('fs');
const router = express.Router();

const { protect } = require('../middleware/authMiddleware');
const {
  upload,
  assignmentUpload,
  normalizeContext,
  hasValidFileSignature,
} = require('../middleware/upload');

// PUBLIC diagnostic endpoint — confirms that the route is mounted
router.get('/ping', (req, res) => {
  res.status(200).json({
    ok: true,
    mounted: true,
    at: new Date().toISOString(),
  });
});

// All routes below this point require authentication
router.use(protect);

// Upload a file
router.post('/', (req, res, next) => {
  const uploader = normalizeContext(req.query?.context) === 'assignment_submit'
    ? assignmentUpload
    : upload;
  uploader.single('file')(req, res, (error) => {
    if (!error) return next();
    const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : (error.statusCode || 400);
    return res.status(status).json({ message: error.message || 'File upload failed.' });
  });
}, async (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      message: 'No file uploaded.',
    });
  }

  if (!await hasValidFileSignature(req.file.path, req.file.mimetype)) {
    try {
      await fs.promises.unlink(req.file.path);
    } catch (error) {
      if (error.code !== 'ENOENT') console.error('[UPLOAD INVALID FILE CLEANUP ERROR]', error);
    }
    return res.status(400).json({ message: 'The uploaded file content does not match its declared type.' });
  }

  // Normalize the upload context from the request body or query
  const context = normalizeContext(
    req.query?.context || req.body?.context
  );

  // Identify the authenticated user's school
  const schoolId = String(req.user.schoolId || 'unknown');

  // Construct the relative and absolute file URLs
  const ownerSegment = context === 'assignment_submit' ? `/${req.user._id}` : '';
  const relativeUrl = `/uploads/${context}/${schoolId}${ownerSegment}/${req.file.filename}`;
  const absoluteUrl = `${req.protocol}://${req.get('host')}${relativeUrl}`;

  // Return upload details
  return res.status(201).json({
    url: absoluteUrl,
    relativeUrl,
    fileName: req.file.filename,
    originalName: req.file.originalname,
    mimeType: req.file.mimetype,
    fileSize: req.file.size,
  });
});

module.exports = router;
