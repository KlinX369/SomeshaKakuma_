const assert = require('node:assert/strict');
const test = require('node:test');
const PlatformCourse = require('../models/PlatformCourse');
const PlatformCourseEnrollment = require('../models/PlatformCourseEnrollment');
const controller = require('../controllers/individualLearningController');

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test('POST /api/individual-learning/courses/:courseId/activity/heartbeat requires an active boolean', async (t) => {
  const originalFindOne = PlatformCourse.findOne;
  PlatformCourse.findOne = async () => ({ _id: 'course-id' });
  t.after(() => { PlatformCourse.findOne = originalFindOne; });

  const res = response();
  await controller.recordCourseHeartbeat({
    params: { courseId: '507f1f77bcf86cd799439011' },
    user: { _id: 'learner-id' },
    body: { sessionId: 'tab-session', heartbeatId: 'heartbeat-1' },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, { message: 'active must be a boolean.' });
});

test('POST heartbeat requires enrollment before recording an active session', async (t) => {
  const originals = {
    findOne: PlatformCourse.findOne,
    exists: PlatformCourseEnrollment.exists,
  };
  PlatformCourse.findOne = async () => ({ _id: '507f1f77bcf86cd799439011' });
  PlatformCourseEnrollment.exists = async () => null;
  t.after(() => {
    PlatformCourse.findOne = originals.findOne;
    PlatformCourseEnrollment.exists = originals.exists;
  });

  const res = response();
  await controller.recordCourseHeartbeat({
    params: { courseId: '507f1f77bcf86cd799439011' },
    user: { _id: 'learner-id' },
    body: { sessionId: 'tab-session', heartbeatId: 'heartbeat-1', active: true },
  }, res);

  assert.equal(res.statusCode, 403);
  assert.match(res.body.message, /Enroll in this course/);
});
