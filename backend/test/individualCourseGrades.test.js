const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const PlatformCourse = require('../models/PlatformCourse');
const PlatformCourseAssignment = require('../models/PlatformCourseAssignment');
const PlatformCourseAssignmentSubmission = require('../models/PlatformCourseAssignmentSubmission');
const PlatformCourseEnrollment = require('../models/PlatformCourseEnrollment');
const PlatformCourseLesson = require('../models/PlatformCourseLesson');
const controller = require('../controllers/individualLearningController');

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

function listQuery(rows) {
  return {
    sort() { return this; },
    lean: async () => rows,
  };
}

test('learner dashboard gradebook groups courses and hides scores in locked chapters', async (t) => {
  const originals = {
    courseFind: PlatformCourse.find,
    enrollmentFind: PlatformCourseEnrollment.find,
    lessonFind: PlatformCourseLesson.find,
    assignmentFind: PlatformCourseAssignment.find,
    submissionFind: PlatformCourseAssignmentSubmission.find,
  };
  const courseId = new mongoose.Types.ObjectId();
  const learnerId = new mongoose.Types.ObjectId();
  const firstAssignmentId = new mongoose.Types.ObjectId();
  const lockedAssignmentId = new mongoose.Types.ObjectId();
  const courses = [{
    _id: courseId,
    title: 'Foundations',
    description: 'Learn the basics.',
    category: 'Science',
    level: 'Beginner',
    status: 'published',
  }];
  const lessons = [{
    _id: new mongoose.Types.ObjectId(),
    courseId,
    chapterTitle: 'Chapter One',
    chapterOrderIndex: 0,
    completionQuestion: 'What did you learn?',
  }];
  const assignments = [
    {
      _id: firstAssignmentId,
      courseId,
      title: 'First task',
      chapterTitle: 'Chapter One',
      chapterOrderIndex: 0,
      subtopicTitle: 'Basics',
      isRequired: true,
      isPublished: true,
      maxScore: 10,
      passMark: 5,
    },
    {
      _id: lockedAssignmentId,
      courseId,
      title: 'Locked task',
      chapterTitle: 'Chapter Two',
      chapterOrderIndex: 1,
      subtopicTitle: 'Advanced',
      isRequired: true,
      isPublished: true,
      maxScore: 20,
      passMark: 10,
    },
  ];
  const submission = {
    assignmentId: firstAssignmentId,
    courseId,
    status: 'graded',
    score: 8,
    feedback: 'Good work.',
    reviewedAt: new Date('2026-12-10T12:00:00.000Z'),
    gradingMethod: 'manual',
    answer: 'Learner-only answer',
  };
  PlatformCourseEnrollment.find = (filter) => {
    if (filter.learnerId) {
      return {
        select() { return this; },
        lean: async () => [{ courseId }],
      };
    }
    return { lean: async () => [{ courseId, learnerId, completedLessonIds: [] }] };
  };
  PlatformCourse.find = () => ({
    select() { return this; },
    sort() { return this; },
    lean: async () => courses,
  });
  PlatformCourseLesson.find = () => listQuery(lessons);
  PlatformCourseAssignment.find = () => listQuery(assignments);
  PlatformCourseAssignmentSubmission.find = () => listQuery([
    submission,
    { ...submission, assignmentId: lockedAssignmentId, score: 18 },
  ]);
  t.after(() => {
    PlatformCourse.find = originals.courseFind;
    PlatformCourseEnrollment.find = originals.enrollmentFind;
    PlatformCourseLesson.find = originals.lessonFind;
    PlatformCourseAssignment.find = originals.assignmentFind;
    PlatformCourseAssignmentSubmission.find = originals.submissionFind;
  });

  const res = response();
  await controller.listLearnerGrades({ user: { _id: learnerId } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.courses.length, 1);
  assert.equal(res.body.courses[0].title, 'Foundations');
  assert.equal(res.body.courses[0].assignments[0].submission.score, 8);
  assert.equal(res.body.courses[0].assignments[0].submission.answer, undefined);
  assert.equal(res.body.courses[0].assignments[1].unitLocked, true);
  assert.equal(res.body.courses[0].assignments[1].submission, null);
});