const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const PlatformCourse = require('../models/PlatformCourse');
const controller = require('../controllers/individualLearningController');
const { UPLOAD_ROOT } = require('../middleware/upload');

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

async function writeThumbnail(extension, mimeType, signature) {
  const directory = path.join(UPLOAD_ROOT, 'platform-course-thumbnails');
  await fs.mkdir(directory, { recursive: true });
  const filename = `test-${crypto.randomBytes(8).toString('hex')}${extension}`;
  const filePath = path.join(directory, filename);
  await fs.writeFile(filePath, signature);
  return { filename, path: filePath, mimetype: mimeType };
}

test('System Admin can create a course with an uploaded thumbnail image', async (t) => {
  const originalCreate = PlatformCourse.create;
  const thumbnail = await writeThumbnail(
    '.png',
    'image/png',
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0])
  );
  let created;
  PlatformCourse.create = async (fields) => {
    created = fields;
    return { _id: 'course-id', ...fields };
  };
  t.after(async () => {
    PlatformCourse.create = originalCreate;
    await fs.unlink(thumbnail.path).catch(() => {});
  });

  const res = response();
  await controller.createCourse({
    body: { title: 'Image course', description: '', category: '', level: 'Beginner', certificateFee: '100' },
    file: thumbnail,
    protocol: 'https',
    get: () => 'api.example.test',
    user: { _id: 'admin-id' },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(
    created.thumbnailUrl,
    `https://api.example.test/uploads/platform-course-thumbnails/${thumbnail.filename}`
  );
});

test('System Admin can replace a course thumbnail with an uploaded image', async (t) => {
  const originalFindById = PlatformCourse.findById;
  const thumbnail = await writeThumbnail('.jpg', 'image/jpeg', Buffer.from([0xff, 0xd8, 0xff, 0x00]));
  const course = {
    _id: '507f1f77bcf86cd799439011',
    title: 'Existing course',
    description: '',
    category: '',
    level: 'Beginner',
    certificateFee: 100,
    thumbnailUrl: '',
    status: 'published',
    publishedAt: null,
    save: async () => {},
  };
  PlatformCourse.findById = async () => course;
  t.after(async () => {
    PlatformCourse.findById = originalFindById;
    await fs.unlink(thumbnail.path).catch(() => {});
  });

  const res = response();
  await controller.updateCourse({
    params: { courseId: course._id },
    body: {},
    file: thumbnail,
    protocol: 'http',
    get: () => 'api.example.test',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(course.thumbnailUrl, `http://api.example.test/uploads/platform-course-thumbnails/${thumbnail.filename}`);
});

test('HTTP thumbnail URLs remain invalid when no image is uploaded', async (t) => {
  const originalFindById = PlatformCourse.findById;
  const course = {
    _id: '507f1f77bcf86cd799439011',
    title: 'Existing course',
    description: '',
    category: '',
    level: 'Beginner',
    certificateFee: 100,
    thumbnailUrl: '',
    status: 'draft',
    publishedAt: null,
    save: async () => {},
  };
  PlatformCourse.findById = async () => course;
  t.after(() => {
    PlatformCourse.findById = originalFindById;
  });

  const res = response();
  await controller.updateCourse({
    params: { courseId: course._id },
    body: { thumbnailUrl: 'http://api.example.test/uploads/platform-course-thumbnails/image.png' },
    protocol: 'http',
    get: () => 'api.example.test',
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /valid HTTPS image URL/);
});

test('Removing a course thumbnail deletes its previous uploaded file', async (t) => {
  const originalFindById = PlatformCourse.findById;
  const thumbnail = await writeThumbnail('.webp', 'image/webp', Buffer.from('RIFF0000WEBP'));
  const course = {
    _id: '507f1f77bcf86cd799439011',
    title: 'Existing course',
    description: '',
    category: '',
    level: 'Beginner',
    certificateFee: 100,
    thumbnailUrl: `http://api.example.test/uploads/platform-course-thumbnails/${thumbnail.filename}`,
    status: 'draft',
    publishedAt: null,
    save: async () => {},
  };
  PlatformCourse.findById = async () => course;
  t.after(() => {
    PlatformCourse.findById = originalFindById;
  });

  const res = response();
  await controller.updateCourse({
    params: { courseId: course._id },
    body: { thumbnailUrl: '' },
    protocol: 'http',
    get: () => 'api.example.test',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(course.thumbnailUrl, '');
  await assert.rejects(fs.access(thumbnail.path));
});

test('Invalid uploaded thumbnail signatures are rejected and removed', async (t) => {
  const originalCreate = PlatformCourse.create;
  const thumbnail = await writeThumbnail('.png', 'image/png', Buffer.from('not an image'));
  PlatformCourse.create = async () => {
    throw new Error('Invalid image should not be saved.');
  };
  t.after(() => {
    PlatformCourse.create = originalCreate;
  });

  const res = response();
  await controller.createCourse({
    body: { title: 'Invalid image course', certificateFee: '100' },
    file: thumbnail,
    protocol: 'https',
    get: () => 'api.example.test',
    user: { _id: 'admin-id' },
  }, res);

  assert.equal(res.statusCode, 400);
  await assert.rejects(fs.access(thumbnail.path));
});