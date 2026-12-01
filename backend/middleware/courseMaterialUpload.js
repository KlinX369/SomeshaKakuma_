const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const STAGING_ROOT = path.join(__dirname, '..', 'private-uploads', 'material-staging');
fs.mkdirSync(STAGING_ROOT, { recursive: true });

const types = {
  '.pdf': { mime: 'application/pdf', extension: '.pdf' },
  '.png': { mime: 'image/png', extension: '.png' },
  '.jpg': { mime: 'image/jpeg', extension: '.jpg' },
  '.jpeg': { mime: 'image/jpeg', extension: '.jpg' },
  '.webp': { mime: 'image/webp', extension: '.webp' },
  '.mp4': { mime: 'video/mp4', extension: '.mp4' },
  '.webm': { mime: 'video/webm', extension: '.webm' },
  '.txt': { mime: 'text/plain', extension: '.txt' },
  '.md': { mime: 'text/markdown', extension: '.md' },
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, STAGING_ROOT),
    filename: (_req, _file, callback) => callback(null, `${crypto.randomBytes(16).toString('hex')}.upload`),
  }),
  limits: { fileSize: 300 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname || '').toLowerCase();
    const type = types[extension];
    if (!type || type.mime !== file.mimetype) {
      return callback(new Error('Use PDF, PNG/JPEG/WebP, MP4/WebM, TXT, or Markdown files.'));
    }
    return callback(null, true);
  },
});

module.exports = { upload, STAGING_ROOT, types };
