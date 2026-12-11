const assert = require('node:assert/strict');
const test = require('node:test');
const PlatformCourse = require('../models/PlatformCourse');
const PlatformCourseAssignment = require('../models/PlatformCourseAssignment');
const PlatformCourseAssignmentSubmission = require('../models/PlatformCourseAssignmentSubmission');
const controller = require('../controllers/individualLearningController');
const assertSafeMongooseFilter = require('../test-support/assertSafeMongooseFilter');

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test('System Admin can create a course with an HTTPS thumbnail and update or clear it later', async (t) => {
  const originals = {
    courseCreate: PlatformCourse.create,
    courseFindById: PlatformCourse.findById,
  };
  let created;
  let saved = false;
  const course = {
    _id: '507f1f77bcf86cd799439011',
    title: 'Existing course',
    description: '',
    category: '',
    level: 'Beginner',
    certificateFee: 100,
    thumbnailUrl: 'https://images.example/course.jpg',
    status: 'draft',
    publishedAt: null,
    save: async () => { saved = true; },
  };
  PlatformCourse.create = async (fields) => {
    created = fields;
    return fields;
  };
  PlatformCourse.findById = async () => course;
  t.after(() => {
    PlatformCourse.create = originals.courseCreate;
    PlatformCourse.findById = originals.courseFindById;
  });

  const createRes = response();
  await controller.createCourse({
    body: { title: 'New course', certificateFee: 100, thumbnailUrl: 'https://images.example/new-course.jpg' },
    user: { _id: 'admin-id' },
  }, createRes);
  assert.equal(createRes.statusCode, 201);
  assert.equal(created.thumbnailUrl, 'https://images.example/new-course.jpg');

  const updateRes = response();
  await controller.updateCourse({
    params: { courseId: course._id },
    body: { thumbnailUrl: '' },
  }, updateRes);
  assert.equal(updateRes.statusCode, 200);
  assert.equal(course.thumbnailUrl, '');
  assert.equal(saved, true);

  const invalidRes = response();
  await controller.createCourse({
    body: { title: 'Invalid course', certificateFee: 100, thumbnailUrl: 'http://images.example/course.jpg' },
    user: { _id: 'admin-id' },
  }, invalidRes);
  assert.equal(invalidRes.statusCode, 400);

  const invalidTypeRes = response();
  await controller.createCourse({
    body: { title: 'Invalid course', certificateFee: 100, thumbnailUrl: { url: 'https://images.example/course.jpg' } },
    user: { _id: 'admin-id' },
  }, invalidTypeRes);
  assert.equal(invalidTypeRes.statusCode, 400);
});

test('System Admin can create a draft course assignment', async (t) => {
  const originals = {
    courseFindById: PlatformCourse.findById,
    assignmentCreate: PlatformCourseAssignment.create,
  };
  let created;
  PlatformCourse.findById = () => ({ select: async () => ({ _id: 'course-id' }) });
  PlatformCourseAssignment.create = async (fields) => {
    created = fields;
    return fields;
  };
  t.after(() => {
    PlatformCourse.findById = originals.courseFindById;
    PlatformCourseAssignment.create = originals.assignmentCreate;
  });

  const res = response();
  await controller.createAssignment({
    params: { courseId: 'course-id' },
    body: { title: 'Draft task', maxScore: 10, passMark: 5, isPublished: false, answerKey: 'Private expected answer' },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(created.isPublished, false);
  assert.equal(created.answerKey, 'Private expected answer');
});

test('Assignment answer keys are excluded from default model selections', () => {
  assert.equal(PlatformCourseAssignment.schema.path('answerKey').options.select, false);
});

test('System Admin cannot lower an assignment maximum below an existing grade', async (t) => {
  const originals = {
    assignmentFindOne: PlatformCourseAssignment.findOne,
    submissionExists: PlatformCourseAssignmentSubmission.exists,
  };
  let saved = false;
  let gradeFilter;
  PlatformCourseAssignment.findOne = () => ({
    select: async () => ({
      _id: 'assignment-id',
      maxScore: 100,
      passMark: 50,
      save: async () => { saved = true; },
    }),
  });
  PlatformCourseAssignmentSubmission.exists = async (filter) => {
    gradeFilter = assertSafeMongooseFilter(filter);
    return true;
  };
  t.after(() => {
    PlatformCourseAssignment.findOne = originals.assignmentFindOne;
    PlatformCourseAssignmentSubmission.exists = originals.submissionExists;
  });

  const res = response();
  await controller.updateAssignment({
    params: { courseId: 'course-id', assignmentId: 'assignment-id' },
    body: { maxScore: 40, passMark: 20 },
  }, res);

  assert.equal(res.statusCode, 409);
  assert.equal(saved, false);
  assert.deepEqual(gradeFilter.score, { $gt: 40 });
});

test('submission list status operators remain safe with Mongoose filter sanitization enabled', async (t) => {
  const originalFind = PlatformCourseAssignmentSubmission.find;
  const filters = [];
  PlatformCourseAssignmentSubmission.find = (filter) => {
    filters.push(assertSafeMongooseFilter(filter));
    return {
      populate() { return this; },
      sort() { return this; },
      limit() { return this; },
      lean: async () => [],
    };
  };
  t.after(() => {
    PlatformCourseAssignmentSubmission.find = originalFind;
  });

  const res = response();
  await controller.listSubmissions({ query: {} }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(filters[0].status, { $in: ['submitted', 'review'] });
  assert.equal(filters[1].status, 'graded');
});
