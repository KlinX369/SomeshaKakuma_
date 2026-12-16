const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const {
  createCourseLessonMediaToken,
  verifyCourseLessonMediaToken,
} = require('../services/courseLessonMediaAccess');

test('course media tickets are scoped, short-lived, and separate from login tokens', (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-only-course-media-secret';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const scope = {
    userId: '507f1f77bcf86cd799439011',
    courseId: '507f1f77bcf86cd799439012',
    lessonId: '507f1f77bcf86cd799439013',
  };
  const token = createCourseLessonMediaToken(scope);
  const decoded = jwt.decode(token);

  assert.equal(verifyCourseLessonMediaToken(token, scope).userId, scope.userId);
  assert.equal(verifyCourseLessonMediaToken(token, { ...scope, courseId: 'different-course' }), null);
  assert.equal(verifyCourseLessonMediaToken(`${token}x`, scope), null);
  assert.equal(decoded.exp - decoded.iat, 60 * 60);
  assert.throws(() => jwt.verify(token, process.env.JWT_SECRET));
});
