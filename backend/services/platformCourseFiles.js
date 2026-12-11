const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { STAGING_ROOT, types } = require('../middleware/courseMaterialUpload');
const {
  courseGenerationTypes,
  hasCourseGenerationSignature,
} = require('./courseGenerationFileTypes');

const COURSE_ROOT = path.join(__dirname, '..', 'private-uploads', 'platform-courses');
const COURSE_GENERATION_ROOT = path.join(__dirname, '..', 'private-uploads', 'course-generation');

const hasValidSignature = async (filePath, mimeType) => {
  const file = await fs.promises.open(filePath, 'r');
  const header = Buffer.alloc(16);
  try {
    const { bytesRead } = await file.read(header, 0, header.length, 0);
    const bytes = header.subarray(0, bytesRead);
    if (mimeType === 'application/pdf') return bytes.subarray(0, 5).toString() === '%PDF-';
    if (mimeType === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    if (mimeType === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (mimeType === 'image/webp') return bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP';
    if (mimeType === 'video/mp4') return bytes.subarray(4, 8).toString() === 'ftyp';
    if (mimeType === 'video/webm') return bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    if (mimeType === 'text/plain' || mimeType === 'text/markdown') return !bytes.includes(0);
    return hasCourseGenerationSignature(bytes, mimeType);
  } finally {
    await file.close();
  }
};

async function storeCourseFile(file, courseId) {
  if (!file) return null;
  const extension = path.extname(file.originalname || '').toLowerCase();
  const type = types[extension];
  if (!type || type.mime !== file.mimetype || !(await hasValidSignature(file.path, type.mime))) {
    await fs.promises.unlink(file.path).catch((error) => {
      if (error.code !== 'ENOENT') console.error('[PLATFORM COURSE UPLOAD CLEANUP ERROR]', error);
    });
    const error = new Error('The uploaded course file is invalid or does not match its file type.');
    error.statusCode = 400;
    throw error;
  }

  const directory = path.join(COURSE_ROOT, String(courseId));
  await fs.promises.mkdir(directory, { recursive: true });
  const fileName = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${type.extension}`;
  const destination = path.join(directory, fileName);
  await fs.promises.rename(file.path, destination);
  return {
    filePath: destination,
    fileName: path.basename(file.originalname || fileName).slice(0, 255),
    mimeType: type.mime,
  };
}

async function storeCourseGenerationFile(file, draftId, sourceIndex) {
  if (!file) return null;
  const extension = path.extname(file.originalname || '').toLowerCase();
  const type = courseGenerationTypes[extension];
  if (!type || !type.mimeTypes.includes(file.mimetype) ||
      !(await hasValidSignature(file.path, file.mimetype))) {
    await fs.promises.unlink(file.path).catch((error) => {
      if (error.code !== 'ENOENT') console.error('[COURSE GENERATION UPLOAD CLEANUP ERROR]', error);
    });
    const error = new Error('The uploaded course source is invalid or does not match its file type.');
    error.statusCode = 400;
    throw error;
  }

  const directory = path.join(COURSE_GENERATION_ROOT, String(draftId));
  await fs.promises.mkdir(directory, { recursive: true });
  const fileName = `${String(sourceIndex).padStart(2, '0')}-${crypto.randomBytes(12).toString('hex')}${type.extension}`;
  const destination = path.join(directory, fileName);
  await fs.promises.rename(file.path, destination);
  return {
    filePath: destination,
    fileName: path.basename(file.originalname || fileName).slice(0, 255),
    mimeType: file.mimetype,
  };
}

function isCourseFilePath(filePath, courseId) {
  const resolvedRoot = path.resolve(COURSE_ROOT, String(courseId));
  const resolvedFile = path.resolve(String(filePath || ''));
  return resolvedFile.startsWith(`${resolvedRoot}${path.sep}`);
}

function isCourseGenerationFilePath(filePath, draftId) {
  const resolvedRoot = path.resolve(COURSE_GENERATION_ROOT, String(draftId));
  const resolvedFile = path.resolve(String(filePath || ''));
  return resolvedFile.startsWith(`${resolvedRoot}${path.sep}`);
}

module.exports = {
  COURSE_ROOT,
  COURSE_GENERATION_ROOT,
  hasValidSignature,
  storeCourseFile,
  storeCourseGenerationFile,
  isCourseFilePath,
  isCourseGenerationFilePath,
};
