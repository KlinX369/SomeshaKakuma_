const fs = require('fs');
const path = require('path');

const configuredRoot = String(process.env.COURSE_STORAGE_ROOT || '').trim();
const COURSE_ROOT = path.resolve(
  configuredRoot || path.join(__dirname, '..', 'private-uploads', 'platform-courses')
);

fs.mkdirSync(COURSE_ROOT, { recursive: true });

function storageKey(courseId, fileName) {
  const safeCourseId = String(courseId || '').trim();
  const safeFileName = path.basename(String(fileName || '').trim());
  if (!safeCourseId || !safeFileName || safeCourseId.includes('/') || safeCourseId.includes('\\')) {
    const error = new Error('The course file storage key is invalid.');
    error.statusCode = 400;
    throw error;
  }
  return path.posix.join(safeCourseId, safeFileName);
}

function resolveStorageKey(key) {
  const normalizedKey = String(key || '').replace(/\\/g, '/');
  if (!normalizedKey || normalizedKey.startsWith('/') || normalizedKey.includes('../')) {
    const error = new Error('The course file storage key is invalid.');
    error.statusCode = 400;
    throw error;
  }
  const resolvedRoot = path.resolve(COURSE_ROOT);
  const resolvedFile = path.resolve(COURSE_ROOT, ...normalizedKey.split('/'));
  if (!resolvedFile.startsWith(`${resolvedRoot}${path.sep}`)) {
    const error = new Error('The course file storage key is invalid.');
    error.statusCode = 400;
    throw error;
  }
  return resolvedFile;
}

function resolveLegacyFilePath(filePath, courseId) {
  if (!filePath) return '';
  const resolvedFile = path.resolve(String(filePath));
  const resolvedRoot = path.resolve(COURSE_ROOT, String(courseId));
  if (resolvedFile.startsWith(`${resolvedRoot}${path.sep}`)) return resolvedFile;

  const fallback = path.resolve(COURSE_ROOT, String(courseId), path.basename(filePath));
  return fallback;
}

function resolveCourseFilePath(lesson, courseId) {
  if (lesson?.storageProvider === 'local' && lesson?.storageKey) {
    return resolveStorageKey(lesson.storageKey);
  }
  return resolveLegacyFilePath(lesson?.filePath, courseId);
}

async function storeLocalCourseFile(file, courseId, fileName) {
  const key = storageKey(courseId, fileName);
  const destination = resolveStorageKey(key);
  await fs.promises.mkdir(path.dirname(destination), { recursive: true });
  await fs.promises.rename(file.path, destination);
  return { storageProvider: 'local', storageKey: key };
}

async function deleteCourseFile(lesson, courseId) {
  const filePath = resolveCourseFilePath(lesson, courseId);
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

module.exports = {
  COURSE_ROOT,
  storageKey,
  resolveStorageKey,
  resolveCourseFilePath,
  storeLocalCourseFile,
  deleteCourseFile,
};
