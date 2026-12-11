const assert = require('node:assert/strict');
const test = require('node:test');
const PlatformCourse = require('../models/PlatformCourse');
const PlatformCourseEnrollment = require('../models/PlatformCourseEnrollment');
const controller = require('../controllers/platformCourseManagementController');
const { normalizeOption } = require('../services/platformCourseTaxonomyService');

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test('course overview reports unique learners, enrollments, and completion rates', async (t) => {
  const originals = {
    courseFind: PlatformCourse.find,
    enrollmentAggregate: PlatformCourseEnrollment.aggregate,
  };
  const courseId = '507f1f77bcf86cd799439011';
  const course = { _id: courseId, title: 'Foundations', status: 'published' };
  PlatformCourse.find = () => ({
    select() { return this; },
    sort() { return this; },
    lean: async () => [course],
  });
  const pipeline = [];
  PlatformCourseEnrollment.aggregate = (stages) => {
    pipeline.push(...stages);
    return {
      allowDiskUse() { return this; },
      then(resolve, reject) {
        return Promise.resolve([{
          courses: [{ _id: courseId, enrollmentCount: 4, completedCount: 2 }],
          totals: [{ enrollmentCount: 4, completedCount: 2 }],
          learners: [{ learnerCount: 3 }],
        }]).then(resolve, reject);
      },
    };
  };
  t.after(() => {
    PlatformCourse.find = originals.courseFind;
    PlatformCourseEnrollment.aggregate = originals.enrollmentAggregate;
  });

  const res = response();
  await controller.getCourseManagementOverview({}, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.overview, {
    totalCourses: 1,
    publishedCourses: 1,
    totalLearners: 3,
    totalEnrollments: 4,
    completedEnrollments: 2,
    completionRate: 50,
  });
  assert.equal(res.body.courses[0].completionRate, 50);
  assert.ok(pipeline.some((stage) => stage.$match?.['learner.role'] === 'individual'));
});

test('learner management search is escaped and only returns enrollment fields', async (t) => {
  const originals = {
    courseFindById: PlatformCourse.findById,
    enrollmentAggregate: PlatformCourseEnrollment.aggregate,
  };
  const courseId = '507f1f77bcf86cd799439011';
  let pipeline;
  PlatformCourse.findById = () => ({
    select() { return this; },
    lean: async () => ({ _id: courseId, title: 'Foundations', status: 'published' }),
  });
  PlatformCourseEnrollment.aggregate = (stages) => {
    pipeline = stages;
    return {
      allowDiskUse() { return this; },
      then(resolve, reject) {
        return Promise.resolve([{
          total: [{ value: 1 }],
          learners: [{
            id: 'learner-id',
            name: 'Amina Learner',
            email: 'amina@example.test',
            status: 'completed',
          }],
        }]).then(resolve, reject);
      },
    };
  };
  t.after(() => {
    PlatformCourse.findById = originals.courseFindById;
    PlatformCourseEnrollment.aggregate = originals.enrollmentAggregate;
  });

  const res = response();
  await controller.listCourseLearners({
    params: { courseId },
    query: { page: '1', limit: '10', status: 'completed', search: '.*' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.pagination.total, 1);
  assert.equal(res.body.learners[0].email, 'amina@example.test');
  assert.equal(Object.hasOwn(res.body.learners[0], 'answer'), false);
  assert.ok(pipeline.some((stage) => stage.$match?.status === 'completed'));
  const searchMatch = pipeline.find((stage) => stage.$match?.$or);
  assert.equal(searchMatch.$match.$or[0]['learner.name'].toString(), '/\\.\\*/i');
});

test('all-course learner directory paginates identifiable individuals only', async (t) => {
  const originalAggregate = PlatformCourseEnrollment.aggregate;
  const searchPipeline = [];
  PlatformCourseEnrollment.aggregate = (stages) => {
    searchPipeline.push(...stages);
    return {
      allowDiskUse() { return this; },
      then(resolve, reject) {
        return Promise.resolve([{
          total: [{ value: 1 }],
          learners: [{
            id: 'learner-id',
            name: 'Amina Learner',
            email: 'amina@example.test',
            courseCount: 2,
            enrollments: 3,
            completedCourses: 1,
          }],
        }]).then(resolve, reject);
      },
    };
  };
  t.after(() => { PlatformCourseEnrollment.aggregate = originalAggregate; });

  const res = response();
  await controller.listAllCourseLearners({
    query: { page: '1', limit: '10', search: '.*' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.learners[0].courseCount, 2);
  assert.equal(res.body.pagination.total, 1);
  assert.ok(searchPipeline.some((stage) => stage.$match?.['learner.role'] === 'individual'));
  const searchMatch = searchPipeline.find((stage) => stage.$match?.$or);
  assert.equal(searchMatch.$match.$or[0]['learner.name'].toString(), '/\\.\\*/i');
});

test('invalid course learner page and status filters return client errors', async () => {
  const invalidCourse = response();
  await controller.listCourseLearners({
    params: { courseId: 'invalid' },
    query: {},
  }, invalidCourse);
  assert.equal(invalidCourse.statusCode, 404);

  const invalidStatus = response();
  await controller.listCourseLearners({
    params: { courseId: '507f1f77bcf86cd799439011' },
    query: { status: 'suspended' },
  }, invalidStatus);
  assert.equal(invalidStatus.statusCode, 400);
});

test('taxonomy options normalize whitespace and reject unsupported types', () => {
  assert.deepEqual(normalizeOption('category', '  Life   Skills '), {
    type: 'category',
    value: 'Life Skills',
    normalizedValue: 'life skills',
  });
  assert.throws(() => normalizeOption('topic', 'Life Skills'), { statusCode: 400 });
});