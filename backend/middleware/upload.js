const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const UPLOAD_ROOT = path.join(__dirname, '..', 'uploads');

const normalizeContext = (raw) =>
  String(raw || 'materials').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) || 'materials';

const uploadTypes = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
};
const logoTypes = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const matchesUploadType = (filename, mimeType) => (
  uploadTypes[path.extname(filename || '').toLowerCase()] === mimeType
);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const context = normalizeContext(req.query?.context || req.body?.context);
    const schoolId = req.user?.schoolId ? String(req.user.schoolId) : 'unknown';
    const ownerSegment = context === 'assignment_submit' && req.user?._id
      ? String(req.user._id)
      : null;
    const dir = path.join(UPLOAD_ROOT, context, schoolId, ...(ownerSegment ? [ownerSegment] : []));
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase().slice(0, 10);
    const rand = crypto.randomBytes(8).toString('hex');
    cb(null, `${Date.now()}-${rand}${ext}`);
  },
});

const createUploader = (limits, fileFilter) => multer({ storage, limits, fileFilter });
const upload = createUploader(
  { fileSize: 300 * 1024 * 1024 },
  (_req, file, callback) => {
    if (matchesUploadType(file.originalname, file.mimetype)) return callback(null, true);
    const error = new Error('Unsupported file type. Use PDF, DOC/DOCX, PNG/JPEG/WebP/GIF, MP4/WebM, TXT, or Markdown.');
    error.statusCode = 400;
    return callback(error);
  }
);
const imageUpload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, callback) => {
      const schoolId = String(req.user?.schoolId || '');
      const dir = path.join(UPLOAD_ROOT, 'school-logos', schoolId);
      fs.mkdirSync(dir, { recursive: true });
      callback(null, dir);
    },
    filename: (_req, file, callback) => {
      const extension = path.extname(file.originalname || '').toLowerCase();
      callback(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${extension}`);
    },
  }),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname || '').toLowerCase();
    if (logoTypes.has(extension) && uploadTypes[extension] === file.mimetype) return callback(null, true);
    const error = new Error('Use a PNG, JPEG, or WebP image no larger than 2 MB.');
    error.statusCode = 400;
    return callback(error);
  },
});

const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, callback) => {
      const userId = String(req.user?._id || '');
      const dir = path.join(UPLOAD_ROOT, 'profile-avatar', userId);
      fs.mkdirSync(dir, { recursive: true });
      callback(null, dir);
    },
    filename: (_req, file, callback) => {
      const extension = path.extname(file.originalname || '').toLowerCase();
      callback(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${extension}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname || '').toLowerCase();
    if (logoTypes.has(extension) && uploadTypes[extension] === file.mimetype) return callback(null, true);
    const error = new Error('Use a PNG, JPEG, or WebP profile photo no larger than 5 MB.');
    error.statusCode = 400;
    return callback(error);
  },
});

const courseThumbnailUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => {
      const dir = path.join(UPLOAD_ROOT, 'platform-course-thumbnails');
      fs.mkdirSync(dir, { recursive: true });
      callback(null, dir);
    },
    filename: (_req, file, callback) => {
      const extension = path.extname(file.originalname || '').toLowerCase();
      callback(null, `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${extension}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname || '').toLowerCase();
    if (logoTypes.has(extension) && uploadTypes[extension] === file.mimetype) return callback(null, true);
    const error = new Error('Use a PNG, JPEG, or WebP course thumbnail no larger than 5 MB.');
    error.statusCode = 400;
    return callback(error);
  },
});

async function hasValidFileSignature(filePath, mimeType) {
  const handle = await fs.promises.open(filePath, 'r');
  const header = Buffer.alloc(16);
  try {
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    const bytes = header.subarray(0, bytesRead);
    if (mimeType === 'application/pdf') return bytes.subarray(0, 5).toString() === '%PDF-';
    if (mimeType === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    if (mimeType === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (mimeType === 'image/webp') return bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP';
    if (mimeType === 'image/gif') return ['GIF87a', 'GIF89a'].includes(bytes.subarray(0, 6).toString());
    if (mimeType === 'video/mp4') return bytes.subarray(4, 8).toString() === 'ftyp';
    if (mimeType === 'video/webm') return bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    if (mimeType === 'application/msword') return bytes.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
    if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      return bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    }
    if (mimeType === 'text/plain' || mimeType === 'text/markdown') return !bytes.includes(0);
    return false;
  } finally {
    await handle.close();
  }
}

const assignmentUpload = createUploader(
  { fileSize: 5 * 1024 * 1024 },
  (_req, file, callback) => {
    const extension = path.extname(file.originalname || '').toLowerCase();
    const allowedTypes = {
      '.pdf': ['application/pdf'],
      '.doc': ['application/msword', 'application/vnd.ms-word'],
      '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
      '.jpg': ['image/jpeg'],
      '.jpeg': ['image/jpeg'],
      '.png': ['image/png'],
    };
    if (allowedTypes[extension]?.includes(file.mimetype)) return callback(null, true);
    const error = new Error('Use a PDF, DOC, DOCX, JPG, JPEG, or PNG file.');
    error.statusCode = 400;
    return callback(error);
  }
);

module.exports = {
  upload,
  imageUpload,
  avatarUpload,
  courseThumbnailUpload,
  assignmentUpload,
  UPLOAD_ROOT,
  normalizeContext,
  matchesUploadType,
  hasValidFileSignature,
};