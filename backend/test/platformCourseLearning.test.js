const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const PlatformCourse = require('../models/PlatformCourse');
const PlatformCourseAssignment = require('../models/PlatformCourseAssignment');
const PlatformCourseAssignmentSubmission = require('../models/PlatformCourseAssignmentSubmission');
const PlatformCourseEnrollment = require('../models/PlatformCourseEnrollment');
const PlatformCourseLesson = require('../models/PlatformCourseLesson');
const PlatformCoursePayment = require('../models/PlatformCoursePayment');
const controller = require('../controllers/individualLearningController');
const { getCourseProgress, getCourseProgressMany } = require('../services/platformCourseCertificateService');
const assertSafeMongooseFilter = require('../test-support/assertSafeMongooseFilter');

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

function listQuery(rows) {
  const query = {
    sort() { return this; },
    lean() { return Promise.resolve(rows); },
    session() { return this; },
  };
  return query;
}

function oneQuery(row) {
  return {
    session() { return this; },
    lean() { return Promise.resolve(row); },
    then(resolve, reject) { return Promise.resolve(row).then(resolve, reject); },
  };
}

test('individual course completion requires every lesson and every required passing score', async (t) => {
  const originals = {
    courseFindById: PlatformCourse.findById,
    lessonFind: PlatformCourseLesson.find,
    assignmentFind: PlatformCourseAssignment.find,
    enrollmentFindOne: PlatformCourseEnrollment.findOne,
    submissionFind: PlatformCourseAssignmentSubmission.find,
  };
  let submissions = [
    { assignmentId: 'required-one', status: 'graded', score: 82 },
    { assignmentId: 'required-two', status: 'graded', score: 68 },
    { assignmentId: 'optional-one', status: 'graded', score: 0 },
  ];
  const enrollment = {
    completedLessonIds: ['lesson-one', 'lesson-two'],
    status: 'enrolled',
  };

  PlatformCourse.findById = () => ({ session() { return this; }, lean: async () => ({ _id: 'course-one' }) });
  PlatformCourseLesson.find = () => listQuery([
    { _id: 'lesson-one', completionQuestion: 'Name the first topic.' },
    { _id: 'lesson-two', completionQuestion: 'Name the second topic.' },
  ]);
  PlatformCourseAssignment.find = () => listQuery([
    { _id: 'required-one', isRequired: true, passMark: 80 },
    { _id: 'required-two', isRequired: true, passMark: 70 },
    { _id: 'optional-one', isRequired: false, passMark: 100 },
  ]);
  PlatformCourseEnrollment.findOne = () => oneQuery(enrollment);
  PlatformCourseAssignmentSubmission.find = () => listQuery(submissions);
  t.after(() => {
    PlatformCourse.findById = originals.courseFindById;
    PlatformCourseLesson.find = originals.lessonFind;
    PlatformCourseAssignment.find = originals.assignmentFind;
    PlatformCourseEnrollment.findOne = originals.enrollmentFindOne;
    PlatformCourseAssignmentSubmission.find = originals.submissionFind;
  });

  const notEligible = await getCourseProgress('course-one', 'learner-one');
  assert.equal(notEligible.percent, 75);
  assert.equal(notEligible.eligible, false);

  submissions = [
    { assignmentId: 'required-one', status: 'graded', score: 82 },
    { assignmentId: 'required-two', status: 'graded', score: 70 },
  ];
  const eligible = await getCourseProgress('course-one', 'learner-one');
  assert.equal(eligible.percent, 100);
  assert.equal(eligible.eligible, true);
});

test('batch course progress uses trusted ObjectId list filters under sanitizeFilter', async (t) => {
  const originals = {
    lessonFind: PlatformCourseLesson.find,
    assignmentFind: PlatformCourseAssignment.find,
    enrollmentFind: PlatformCourseEnrollment.find,
    submissionFind: PlatformCourseAssignmentSubmission.find,
  };
  const filters = [];
  const captureFind = () => (filter) => {
    filters.push(assertSafeMongooseFilter(filter));
    return listQuery([]);
  };
  PlatformCourseLesson.find = captureFind();
  PlatformCourseAssignment.find = captureFind();
  PlatformCourseEnrollment.find = captureFind();
  PlatformCourseAssignmentSubmission.find = captureFind();
  t.after(() => {
    PlatformCourseLesson.find = originals.lessonFind;
    PlatformCourseAssignment.find = originals.assignmentFind;
    PlatformCourseEnrollment.find = originals.enrollmentFind;
    PlatformCourseAssignmentSubmission.find = originals.submissionFind;
  });

  const courseId = new mongoose.Types.ObjectId();
  const learnerId = new mongoose.Types.ObjectId();
  await getCourseProgressMany([{ _id: courseId }], learnerId);

  assert.equal(filters.length, 4);
  assert.ok(filters.every((filter) => Array.isArray(filter.courseId.$in)));
  assert.ok(filters.every((filter) => filter.courseId.$in[0].equals(courseId)));
});

test('individual course catalog includes the saved thumbnail URL', async (t) => {
  const originals = {
    courseFind: PlatformCourse.find,
    lessonFind: PlatformCourseLesson.find,
    assignmentFind: PlatformCourseAssignment.find,
    enrollmentFind: PlatformCourseEnrollment.find,
    submissionFind: PlatformCourseAssignmentSubmission.find,
  };
  const course = {
    _id: 'course-one',
    code: 'COURSE01',
    title: 'Course with thumbnail',
    description: 'Course description',
    thumbnailUrl: 'https://images.example/course.jpg',
    category: 'Learning',
    level: 'Beginner',
    certificateFee: 100,
    status: 'published',
  };
  PlatformCourse.find = () => ({
    sort() { return this; },
    lean: async () => [course],
  });
  PlatformCourseLesson.find = () => listQuery([]);
  PlatformCourseAssignment.find = () => listQuery([]);
  PlatformCourseEnrollment.find = () => listQuery([]);
  PlatformCourseAssignmentSubmission.find = () => listQuery([]);
  t.after(() => {
    PlatformCourse.find = originals.courseFind;
    PlatformCourseLesson.find = originals.lessonFind;
    PlatformCourseAssignment.find = originals.assignmentFind;
    PlatformCourseEnrollment.find = originals.enrollmentFind;
    PlatformCourseAssignmentSubmission.find = originals.submissionFind;
  });

  const res = response();
  await controller.listCourses({ user: { _id: 'learner-one' } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.courses[0].thumbnailUrl, course.thumbnailUrl);
});

test('individual course detail exposes the learner grading review date', async (t) => {
  const originals = {
    courseFindOne: PlatformCourse.findOne,
    courseFindById: PlatformCourse.findById,
    lessonFind: PlatformCourseLesson.find,
    assignmentFind: PlatformCourseAssignment.find,
    enrollmentFindOne: PlatformCourseEnrollment.findOne,
    submissionFind: PlatformCourseAssignmentSubmission.find,
    paymentFindOne: PlatformCoursePayment.findOne,
  };
  const reviewedAt = new Date('2026-12-10T12:00:00.000Z');
  const courseId = new mongoose.Types.ObjectId();
  const course = {
    _id: courseId,
    code: 'COURSE01',
    title: 'Foundations',
    category: 'Science',
    level: 'Beginner',
    certificateFee: 250,
    status: 'published',
  };
  const assignment = {
    _id: 'assignment-one',
    title: 'Matter observation',
    chapterTitle: 'Foundations',
    chapterOrderIndex: 0,
    subtopicTitle: 'Matter',
    isRequired: true,
    isPublished: true,
    maxScore: 10,
    passMark: 6,
  };
  const submission = {
    assignmentId: assignment._id,
    status: 'graded',
    score: 8,
    feedback: 'Clear observations.',
    reviewedAt,
    gradingMethod: 'manual',
  };
  PlatformCourse.findOne = () => Promise.resolve(course);
  PlatformCourse.findById = () => ({
    session() { return this; },
    lean: async () => course,
  });
  PlatformCourseLesson.find = () => listQuery([]);
  PlatformCourseAssignment.find = () => listQuery([assignment]);
  PlatformCourseEnrollment.findOne = () => oneQuery({ completedLessonIds: [], save: async () => {} });
  PlatformCourseAssignmentSubmission.find = () => listQuery([submission]);
  PlatformCoursePayment.findOne = () => ({
    sort() { return this; },
    select() { return this; },
    lean: async () => null,
  });
  t.after(() => {
    PlatformCourse.findOne = originals.courseFindOne;
    PlatformCourse.findById = originals.courseFindById;
    PlatformCourseLesson.find = originals.lessonFind;
    PlatformCourseAssignment.find = originals.assignmentFind;
    PlatformCourseEnrollment.findOne = originals.enrollmentFindOne;
    PlatformCourseAssignmentSubmission.find = originals.submissionFind;
    PlatformCoursePayment.findOne = originals.paymentFindOne;
  });

  const res = response();
  await controller.getCourse({
    params: { courseId: String(courseId) },
    user: { _id: 'learner-one' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.assignments[0].submission.reviewedAt.toISOString(), reviewedAt.toISOString());
  assert.equal(res.body.assignments[0].submission.gradingMethod, 'manual');
});
