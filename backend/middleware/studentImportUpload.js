const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const STAGING_ROOT = path.join(__dirname, '..', 'private-uploads', 'student-import-staging');
fs.mkdirSync(STAGING_ROOT, { recursive: true });

const allowedTypes = {
  '.csv': ['text/csv', 'application/csv', 'application/vnd.ms-excel', 'application/x-csv', 'text/plain'],
  '.xlsx': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
};

function makeStagingFilename(originalname) {
  const extension = path.extname(originalname || '').toLowerCase();
  return `${crypto.randomBytes(16).toString('hex')}${allowedTypes[extension] ? extension : '.import'}`;
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, STAGING_ROOT),
    filename: (_req, file, callback) => callback(null, makeStagingFilename(file.originalname)),
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname || '').toLowerCase();
    if (!allowedTypes[extension]?.includes(file.mimetype)) {
      return callback(new Error('Use a .xlsx or .csv file for user import.'));
    }
    return callback(null, true);
  },
});

module.exports = {
  upload,
  STAGING_ROOT,
  allowedTypes,
  makeStagingFilename,
};
