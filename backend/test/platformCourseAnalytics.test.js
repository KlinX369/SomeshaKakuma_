const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const PlatformCourse = require('../models/PlatformCourse');
const PlatformCourseEnrollment = require('../models/PlatformCourseEnrollment');
const PlatformCourseActiveTime = require('../models/PlatformCourseActiveTime');
const PlatformCourseActivity = require('../models/PlatformCourseActivity');
const PlatformCourseGradeEvent = require('../models/PlatformCourseGradeEvent');
const PlatformCourseLesson = require('../models/PlatformCourseLesson');
const PlatformCourseAssignment = require('../models/PlatformCourseAssignment');
const PlatformCourseAssignmentSubmission = require('../models/PlatformCourseAssignmentSubmission');
const Staff = require('../models/Schema');
const controller = require('../controllers/platformCourseManagementController');
const { dateKeyInNairobi } = require('../services/platformCourseLearningService');

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

function query(value) {
  return {
    select() { return this; },
    sort() { return this; },
    skip() { return this; },
    limit() { return this; },
    lean: async () => value,
  };
}

test('cohort analytics returns a filled daily series and individual-only aggregate summary', async (t) => {
  const originals = {
    courseFindById: PlatformCourse.findById,
    enrollmentAggregate: PlatformCourseEnrollment.aggregate,
    activeAggregate: PlatformCourseActiveTime.aggregate,
    activityAggregate: PlatformCourseActivity.aggregate,
    gradeAggregate: PlatformCourseGradeEvent.aggregate,
  };
  const courseId = new mongoose.Types.ObjectId();
  const learnerId = new mongoose.Types.ObjectId();
  const course = { _id: courseId, title: 'Foundations', status: 'published' };
  PlatformCourse.findById = () => query(course);
  PlatformCourseEnrollment.aggregate = async () => [{
    enrolled: 2,
    completed: 1,
    learnerIds: [learnerId, new mongoose.Types.ObjectId()],
  }];
  PlatformCourseActiveTime.aggregate = async (pipeline) => (
    pipeline.some((stage) => stage.$count)
      ? [{ value: 1 }]
      : [{ _id: '2026-12-11', activeLearners: 1, activeSeconds: 120 }]
  );
  PlatformCourseActivity.aggregate = async () => [{ _id: '2026-12-11', lessonsCompleted: 2 }];
  PlatformCourseGradeEvent.aggregate = async () => [{
    _id: '2026-12-11',
    assignmentsGraded: 1,
    scorePercentTotal: 80,
  }];
  t.after(() => {
    PlatformCourse.findById = originals.courseFindById;
    PlatformCourseEnrollment.aggregate = originals.enrollmentAggregate;
    PlatformCourseActiveTime.aggregate = originals.activeAggregate;
    PlatformCourseActivity.aggregate = originals.activityAggregate;
    PlatformCourseGradeEvent.aggregate = originals.gradeAggregate;
  });

  const res = response();
  await controller.getCourseAnalytics({
    params: { courseId: String(courseId) },
    query: { from: '2026-12-11', to: '2026-12-11' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.course, { id: String(courseId), title: 'Foundations', status: 'published' });
  assert.deepEqual(res.body.summary, {
    enrolled: 2,
    completed: 1,
    completionRate: 50,
    activeLearners: 1,
    totalActiveSeconds: 120,
    averageScorePercent: 80,
  });
  assert.deepEqual(res.body.daily, [{
    date: '2026-12-11',
    activeLearners: 1,
    lessonsCompleted: 2,
    assignmentsGraded: 1,
    averageScorePercent: 80,
    activeSeconds: 120,
  }]);
});

test('learner analytics returns safe score history and paginated lesson timelines', async (t) => {
  const originals = {
    courseFindById: PlatformCourse.findById,
    staffFindById: Staff.findById,
    enrollmentFindOne: PlatformCourseEnrollment.findOne,
    lessonFind: PlatformCourseLesson.find,
    assignmentFind: PlatformCourseAssignment.find,
    submissionFind: PlatformCourseAssignmentSubmission.find,
    activeAggregate: PlatformCourseActiveTime.aggregate,
    activityAggregate: PlatformCourseActivity.aggregate,
    activityCount: PlatformCourseActivity.countDocuments,
    activityFind: PlatformCourseActivity.find,
    gradeAggregate: PlatformCourseGradeEvent.aggregate,
    gradeCount: PlatformCourseGradeEvent.countDocuments,
    gradeFind: PlatformCourseGradeEvent.find,
  };
  const courseId = new mongoose.Types.ObjectId();
  const learnerId = new mongoose.Types.ObjectId();
  const lessonId = new mongoose.Types.ObjectId();
  const assignmentId = new mongoose.Types.ObjectId();
  const today = dateKeyInNairobi();
  const yesterday = dateKeyInNairobi(new Date(Date.parse(`${today}T00:00:00Z`) - 86400000));
  const course = { _id: courseId, title: 'Foundations' };
  const lesson = { _id: lessonId, title: 'Matter' };
  const gradeEvent = {
    dateKey: today,
    assignmentId,
    assignmentTitle: 'Matter check',
    score: 8,
    maxScore: 10,
    gradedAt: new Date('2026-12-11T12:00:00Z'),
  };
  PlatformCourse.findById = () => query(course);
  Staff.findById = () => query({
    _id: learnerId,
    role: 'individual',
    name: 'Amina Learner',
    email: 'amina@example.test',
    photoUrl: 'avatar.png',
  });
  PlatformCourseEnrollment.findOne = () => query({
    status: 'enrolled',
    enrolledAt: new Date('2026-12-01T00:00:00Z'),
    completedAt: null,
    completedLessonIds: [lessonId],
  });
  PlatformCourseLesson.find = (filter) => query(
    filter._id ? [lesson] : [{ ...lesson, orderIndex: 1 }]
  );
  PlatformCourseAssignment.find = () => query([{
    _id: assignmentId, isRequired: true, passMark: 6,
  }]);
  PlatformCourseAssignmentSubmission.find = () => query([{
    assignmentId, status: 'graded', score: 8,
  }]);
  PlatformCourseActiveTime.aggregate = async (pipeline) => (
    pipeline.some((stage) => stage.$group?.activeSeconds)
      ? [{ _id: today, activeSeconds: 60 }]
      : [{ _id: yesterday }, { _id: today }]
  );
  PlatformCourseActivity.aggregate = async (pipeline) => (
    pipeline.some((stage) => stage.$group?._id === '$dateKey')
      ? [{ _id: yesterday }, { _id: today }]
      : [
        { _id: { date: today, type: 'visit' }, count: 1 },
        { _id: { date: today, type: 'lesson_completed' }, count: 1 },
      ]
  );
  PlatformCourseActivity.countDocuments = async () => 1;
  PlatformCourseActivity.find = () => query([{
    dateKey: today,
    eventKey: `lesson:${lessonId}`,
  }]);
  PlatformCourseGradeEvent.aggregate = async (pipeline) => (
    pipeline.some((stage) => stage.$group?._id === '$dateKey')
      ? [{ _id: today, count: 1 }]
      : [{ _id: null, count: 1, scorePercentTotal: 80 }]
  );
  PlatformCourseGradeEvent.countDocuments = async () => 1;
  PlatformCourseGradeEvent.find = () => query([gradeEvent]);
  t.after(() => {
    PlatformCourse.findById = originals.courseFindById;
    Staff.findById = originals.staffFindById;
    PlatformCourseEnrollment.findOne = originals.enrollmentFindOne;
    PlatformCourseLesson.find = originals.lessonFind;
    PlatformCourseAssignment.find = originals.assignmentFind;
    PlatformCourseAssignmentSubmission.find = originals.submissionFind;
    PlatformCourseActiveTime.aggregate = originals.activeAggregate;
    PlatformCourseActivity.aggregate = originals.activityAggregate;
    PlatformCourseActivity.countDocuments = originals.activityCount;
    PlatformCourseActivity.find = originals.activityFind;
    PlatformCourseGradeEvent.aggregate = originals.gradeAggregate;
    PlatformCourseGradeEvent.countDocuments = originals.gradeCount;
    PlatformCourseGradeEvent.find = originals.gradeFind;
  });

  const res = response();
  await controller.getLearnerCourseAnalytics({
    params: { courseId: String(courseId), learnerId: String(learnerId) },
    query: { from: today, to: today },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.learner.id, String(learnerId));
  assert.equal(res.body.enrollment.progressPercent, 100);
  assert.equal(res.body.summary.streakDays, 2);
  assert.equal(res.body.summary.longestStreak, 2);
  assert.deepEqual(res.body.activity, [{
    date: today,
    visits: 1,
    lessonsCompleted: 1,
    assignmentsGraded: 1,
    activeSeconds: 60,
  }]);
  assert.deepEqual(res.body.performance[0], {
    date: today,
    assignmentId: String(assignmentId),
    assignmentTitle: 'Matter check',
    score: 8,
    maxScore: 10,
    scorePercent: 80,
    gradedAt: gradeEvent.gradedAt,
  });
  assert.deepEqual(res.body.lessonCompletions, [{
    date: today,
    lessonId: String(lessonId),
    title: 'Matter',
  }]);
  assert.equal(Object.hasOwn(res.body.performance[0], 'answer'), false);
  assert.ok(res.body.pagination);
});

test('analytics rejects invalid or overlong date ranges before querying data', async (t) => {
  const originalFindById = PlatformCourse.findById;
  let queried = false;
  PlatformCourse.findById = () => { queried = true; return query(null); };
  t.after(() => { PlatformCourse.findById = originalFindById; });

  const invalidDate = response();
  await controller.getCourseAnalytics({
    params: { courseId: '507f1f77bcf86cd799439011' },
    query: { from: '2026-02-30', to: '2026-03-01' },
  }, invalidDate);
  assert.equal(invalidDate.statusCode, 400);
  assert.equal(queried, false);

  const longRange = response();
  await controller.getCourseAnalytics({
    params: { courseId: '507f1f77bcf86cd799439011' },
    query: { from: '2025-01-01', to: '2026-01-02' },
  }, longRange);
  assert.equal(longRange.statusCode, 400);
});

test('all-history course analytics groups activity by month without a one-year cutoff', async (t) => {
  const originals = {
    courseFindById: PlatformCourse.findById,
    enrollmentAggregate: PlatformCourseEnrollment.aggregate,
    activeAggregate: PlatformCourseActiveTime.aggregate,
    activityAggregate: PlatformCourseActivity.aggregate,
    gradeAggregate: PlatformCourseGradeEvent.aggregate,
  };
  const courseId = new mongoose.Types.ObjectId();
  const learnerId = new mongoose.Types.ObjectId();
  const course = { _id: courseId, title: 'Foundations', status: 'published', createdAt: new Date() };
  let dateFilter;
  PlatformCourse.findById = () => query(course);
  PlatformCourseEnrollment.aggregate = async () => [{
    enrolled: 1,
    completed: 0,
    learnerIds: [learnerId],
  }];
  PlatformCourseActiveTime.aggregate = async (pipeline) => {
    const match = pipeline.find((stage) => stage.$match?.dateKey)?.$match.dateKey;
    if (match) dateFilter = match;
    return pipeline.some((stage) => stage.$count)
      ? [{ value: 1 }]
      : [{ _id: '2026-12', activeLearners: 1, activeSeconds: 240 }];
  };
  PlatformCourseActivity.aggregate = async () => [{ _id: '2026-12', lessonsCompleted: 2 }];
  PlatformCourseGradeEvent.aggregate = async () => [{
    _id: '2026-12',
    assignmentsGraded: 1,
    scorePercentTotal: 80,
  }];
  t.after(() => {
    PlatformCourse.findById = originals.courseFindById;
    PlatformCourseEnrollment.aggregate = originals.enrollmentAggregate;
    PlatformCourseActiveTime.aggregate = originals.activeAggregate;
    PlatformCourseActivity.aggregate = originals.activityAggregate;
    PlatformCourseGradeEvent.aggregate = originals.gradeAggregate;
  });

  const res = response();
  await controller.getCourseAnalytics({
    params: { courseId: String(courseId) },
    query: { period: 'all' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.bucket, 'month');
  assert.equal(res.body.daily.length, 1);
  assert.match(res.body.daily[0].date, /^\d{4}-\d{2}$/);
  assert.equal(res.body.daily[0].activeSeconds, 240);
  assert.equal(res.body.daily[0].averageScorePercent, 80);
  assert.deepEqual(Object.keys(dateFilter), ['$lte']);
  assert.match(dateFilter.$lte, /^\d{4}-\d{2}-\d{2}$/);
});

test('cross-course learner analytics compares progress, active time and monthly performance', async (t) => {
  const originals = {
    staffFindById: Staff.findById,
    enrollmentFind: PlatformCourseEnrollment.find,
    courseFind: PlatformCourse.find,
    lessonFind: PlatformCourseLesson.find,
    assignmentFind: PlatformCourseAssignment.find,
    submissionFind: PlatformCourseAssignmentSubmission.find,
    activeAggregate: PlatformCourseActiveTime.aggregate,
    activityAggregate: PlatformCourseActivity.aggregate,
    gradeAggregate: PlatformCourseGradeEvent.aggregate,
  };
  const courseId = new mongoose.Types.ObjectId();
  const learnerId = new mongoose.Types.ObjectId();
  const lessonId = new mongoose.Types.ObjectId();
  const assignmentId = new mongoose.Types.ObjectId();
  const today = new Date();
  const date = dateKeyInNairobi(today);
  const month = date.slice(0, 7);
  const enrollment = {
    courseId,
    learnerId,
    status: 'enrolled',
    enrolledAt: today,
    completedLessonIds: [lessonId],
  };
  Staff.findById = () => query({
    _id: learnerId,
    role: 'individual',
    name: 'Amina Learner',
    email: 'amina@example.test',
  });
  PlatformCourseEnrollment.find = () => query([enrollment]);
  PlatformCourse.find = () => query([{
    _id: courseId,
    title: 'Foundations',
    category: 'Science',
    level: 'Beginner',
    status: 'published',
    createdAt: today,
  }]);
  PlatformCourseLesson.find = () => query([{ _id: lessonId, courseId }]);
  PlatformCourseAssignment.find = () => query([{
    _id: assignmentId,
    courseId,
    isRequired: true,
    passMark: 60,
  }]);
  PlatformCourseAssignmentSubmission.find = () => query([{
    courseId,
    assignmentId,
    status: 'graded',
    score: 80,
  }]);
  PlatformCourseActiveTime.aggregate = async () => [{
    _id: { courseId, date },
    activeSeconds: 300,
  }];
  PlatformCourseActivity.aggregate = async () => [{
    _id: { courseId, date, type: 'lesson_completed' },
    count: 1,
  }];
  PlatformCourseGradeEvent.aggregate = async () => [{
    _id: { courseId, date: month },
    count: 1,
    scorePercentTotal: 80,
  }];
  t.after(() => {
    Staff.findById = originals.staffFindById;
    PlatformCourseEnrollment.find = originals.enrollmentFind;
    PlatformCourse.find = originals.courseFind;
    PlatformCourseLesson.find = originals.lessonFind;
    PlatformCourseAssignment.find = originals.assignmentFind;
    PlatformCourseAssignmentSubmission.find = originals.submissionFind;
    PlatformCourseActiveTime.aggregate = originals.activeAggregate;
    PlatformCourseActivity.aggregate = originals.activityAggregate;
    PlatformCourseGradeEvent.aggregate = originals.gradeAggregate;
  });

  const res = response();
  await controller.getLearnerPlatformAnalytics({
    params: { learnerId: String(learnerId) },
    query: { period: 'all' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.learner.id, String(learnerId));
  assert.equal(res.body.summary.courseCount, 1);
  assert.equal(res.body.summary.totalActiveSeconds, 300);
  assert.equal(res.body.summary.averageScorePercent, 80);
  assert.equal(res.body.courses[0].progressPercent, 100);
  assert.equal(res.body.courses[0].streakDays, 1);
  assert.deepEqual(res.body.timeline, [{
    date: month,
    courseId: String(courseId),
    activeSeconds: 300,
    visits: 0,
    lessonsCompleted: 1,
    assignmentsGraded: 1,
    averageScorePercent: 80,
  }]);
});
