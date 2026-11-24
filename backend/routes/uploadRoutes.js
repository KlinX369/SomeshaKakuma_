const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const { upload, normalizeContext } = require('../middleware/upload');

router.use(protect);

router.post('/', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'No file uploaded.' });

  const context = normalizeContext(req.body?.context || req.query?.context);
  const schoolId = String(req.user.schoolId || 'unknown');
  const relativeUrl = `/uploads/${context}/${schoolId}/${req.file.filename}`;
  const absoluteUrl = `${req.protocol}://${req.get('host')}${relativeUrl}`;

  res.status(201).json({
    url: absoluteUrl,
    relativeUrl,
    fileName: req.file.filename,
    originalName: req.file.originalname,
    mimeType: req.file.mimetype,
    fileSize: req.file.size,
  });
});

module.exports = router;