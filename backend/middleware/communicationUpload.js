const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const PRIVATE_UPLOAD_ROOT = path.join(__dirname, '..', 'private-uploads', 'communications');
fs.mkdirSync(PRIVATE_UPLOAD_ROOT, { recursive: true });

const formats = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
};

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, PRIVATE_UPLOAD_ROOT),
  filename: (_req, file, callback) => {
    const extension = path.extname(file.originalname || '').toLowerCase();
    callback(null, `${crypto.randomBytes(16).toString('hex')}${extension}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname || '').toLowerCase();
    const acceptedMime = formats[extension];
    if (!acceptedMime || acceptedMime !== file.mimetype) {
      return callback(new Error('Only PDF, PNG, JPEG, WebP, TXT, and Markdown attachments are accepted.'));
    }
    return callback(null, true);
  },
});

module.exports = { upload, PRIVATE_UPLOAD_ROOT, formats };
