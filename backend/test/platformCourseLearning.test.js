const assert = require('node:assert/strict');
const test = require('node:test');
const PlatformCourse = require('../models/PlatformCourse');
const PlatformCourseAssignment = require('../models/PlatformCourseAssignment');
const PlatformCourseAssignmentSubmission = require('../models/PlatformCourseAssignmentSubmission');
const PlatformCourseEnrollment = require('../models/PlatformCourseEnrollment');
const PlatformCourseLesson = require('../models/PlatformCourseLesson');
const { getCourseProgress } = require('../services/platformCourseCertificateService');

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
