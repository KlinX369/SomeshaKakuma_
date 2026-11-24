const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const UPLOAD_ROOT = path.join(__dirname, '..', 'uploads');

const normalizeContext = (raw) =>
  String(raw || 'materials').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) || 'materials';

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const context = normalizeContext(req.body?.context || req.query?.context);
    const schoolId = req.user?.schoolId ? String(req.user.schoolId) : 'unknown';
    const dir = path.join(UPLOAD_ROOT, context, schoolId);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase().slice(0, 10);
    const rand = crypto.randomBytes(8).toString('hex');
    cb(null, `${Date.now()}-${rand}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 300 * 1024 * 1024 }, // 300 MB
});

module.exports = { upload, UPLOAD_ROOT, normalizeContext };