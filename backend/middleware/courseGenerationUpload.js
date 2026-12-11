const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { STAGING_ROOT } = require('./courseMaterialUpload');
const { courseGenerationTypes } = require('../services/courseGenerationFileTypes');

const MAX_SOURCE_FILES = 30;
const DEFAULT_MAX_FILE_SIZE = 100 * 1024 * 1024;
const configuredMaxFiles = Number(process.env.AI_COURSE_MAX_FILES);
const MAX_FILES = Number.isSafeInteger(configuredMaxFiles) && configuredMaxFiles > 0
  ? Math.min(configuredMaxFiles, MAX_SOURCE_FILES)
  : MAX_SOURCE_FILES;
const configuredMaxFileSize = Number(process.env.AI_COURSE_MAX_FILE_BYTES);
const MAX_FILE_SIZE = Number.isSafeInteger(configuredMaxFileSize) && configuredMaxFileSize > 0
  ? Math.min(configuredMaxFileSize, DEFAULT_MAX_FILE_SIZE)
  : DEFAULT_MAX_FILE_SIZE;

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, STAGING_ROOT),
    filename: (_req, _file, callback) => callback(null, `${crypto.randomBytes(16).toString('hex')}.source`),
  }),
  limits: { fileSize: MAX_FILE_SIZE, files: MAX_FILES },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname || '').toLowerCase();
    if (!courseGenerationTypes[extension]?.mimeTypes.includes(file.mimetype)) {
      return callback(new Error('This course source format is not supported or its extension does not match its MIME type.'));
    }
    return callback(null, true);
  },
});

module.exports = { upload, MAX_SOURCE_FILES: MAX_FILES, MAX_FILE_SIZE };
