
const express = require('express');
const router = express.Router();

const { protect } = require('../middleware/authMiddleware');
const { upload, normalizeContext } = require('../middleware/upload');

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
router.post('/', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      message: 'No file uploaded.',
    });
  }

  // Normalize the upload context from the request body or query
  const context = normalizeContext(
    req.body?.context || req.query?.context
  );

  // Identify the authenticated user's school
  const schoolId = String(req.user.schoolId || 'unknown');

  // Construct the relative and absolute file URLs
  const relativeUrl = `/uploads/${context}/${schoolId}/${req.file.filename}`;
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
