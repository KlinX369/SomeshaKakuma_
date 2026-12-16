const assert = require('node:assert/strict');
const test = require('node:test');
const PlatformCourse = require('../models/PlatformCourse');
const PlatformCourseLesson = require('../models/PlatformCourseLesson');
const controller = require('../controllers/individualLearningController');
const { createCourseLessonMediaToken } = require('../services/courseLessonMediaAccess');

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    setHeader() {},
  };
}

test('missing private course files return 404 for PDF downloads and media streams', async (t) => {
  const originalCourseFindOne = PlatformCourse.findOne;
  const originalLessonFindOne = PlatformCourseLesson.findOne;
  const previousSecret = process.env.JWT_SECRET;
  const courseId = '507f1f77bcf86cd799439011';
  const lessonId = '507f1f77bcf86cd799439012';
  const userId = '507f1f77bcf86cd799439013';
  const lesson = {
    _id: lessonId,
    kind: 'video',
    mimeType: 'video/mp4',
    fileName: 'missing.pdf',
    storageProvider: 'local',
    storageKey: `${courseId}/missing.pdf`,
  };

  process.env.JWT_SECRET = 'test-only-course-file-secret';
  PlatformCourse.findOne = async () => ({ _id: courseId });
  PlatformCourseLesson.findOne = () => ({
    select: async () => lesson,
  });
  t.after(() => {
    PlatformCourse.findOne = originalCourseFindOne;
    PlatformCourseLesson.findOne = originalLessonFindOne;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const pdfResponse = response();
  await controller.downloadLesson({
    params: { courseId, lessonId },
    user: { _id: userId, role: 'system-admin' },
    method: 'GET',
    headers: {},
  }, pdfResponse);
  assert.equal(pdfResponse.statusCode, 404);
  assert.equal(pdfResponse.body.message, 'Course file not found.');

  const token = createCourseLessonMediaToken({ userId, courseId, lessonId });
  const mediaResponse = response();
  await controller.streamLessonMedia({
    params: { courseId, lessonId },
    query: { accessToken: token },
    method: 'GET',
    headers: {},
  }, mediaResponse);
  assert.equal(mediaResponse.statusCode, 404);
  assert.equal(mediaResponse.body.message, 'Course file not found.');
});
