const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const PlatformCourseActivity = require('../models/PlatformCourseActivity');
const PlatformCourseEnrollment = require('../models/PlatformCourseEnrollment');
const Staff = require('../models/Schema');
const assertSafeMongooseFilter = require('../test-support/assertSafeMongooseFilter');
const {
  dateKeyInNairobi,
  getChapter,
  getCourseUnits,
  getCourseLeaderboard,
} = require('../services/platformCourseLearningService');

function makeProgress({ lessons = [], assignments = [], completedLessonIds = [], submissions = [] } = {}) {
  return {
    lessons,
    assignments,
    enrollment: { completedLessonIds },
    submissionsByAssignment: new Map(submissions),
  };
}

test('Nairobi day keys account for local midnight rather than UTC midnight', () => {
  assert.equal(dateKeyInNairobi(new Date('2024-01-01T21:30:00.000Z')), '2024-01-02');
});

test('an optional-only chapter is complete and does not block the next chapter', () => {
  const optionalTask = { _id: 'task-optional', chapterTitle: 'Optional', chapterOrderIndex: 1, isRequired: false };
  const nextLesson = { _id: 'lesson-next', chapterTitle: 'Next', chapterOrderIndex: 2 };
  const units = getCourseUnits(makeProgress({
    lessons: [nextLesson],
    assignments: [optionalTask],
  }));

  assert.equal(units[0].completed, true);
  assert.equal(units[0].progressPercent, 100);
  assert.equal(units[1].locked, false);
});

test('a later chapter remains locked until every required item in the previous chapter is complete', () => {
  const lesson = { _id: 'lesson-1', chapterTitle: 'First', chapterOrderIndex: 1 };
  const requiredTask = { _id: 'task-1', chapterTitle: 'First', chapterOrderIndex: 1, isRequired: true, passMark: 7 };
  const nextLesson = { _id: 'lesson-2', chapterTitle: 'Second', chapterOrderIndex: 2 };
  const incomplete = getCourseUnits(makeProgress({ lessons: [lesson, nextLesson], assignments: [requiredTask] }));
  assert.equal(incomplete[1].locked, true);

  const complete = getCourseUnits(makeProgress({
    lessons: [lesson, nextLesson],
    assignments: [requiredTask],
    completedLessonIds: [lesson._id],
    submissions: [['task-1', { status: 'graded', score: 7 }]],
  }));
  assert.equal(complete[0].completed, true);
  assert.equal(complete[1].locked, false);
});

test('chapters with the same title remain distinct when their configured order differs', () => {
  assert.notEqual(
    getChapter({ chapterTitle: 'Review', chapterOrderIndex: 1 }).key,
    getChapter({ chapterTitle: 'Review', chapterOrderIndex: 2 }).key
  );
});

test('course leaderboard safely resolves enrolled learner names using an ObjectId $in filter', async (t) => {
  const originals = {
    aggregate: PlatformCourseActivity.aggregate,
    activityFind: PlatformCourseActivity.find,
    enrollmentFind: PlatformCourseEnrollment.find,
    staffFind: Staff.find,
  };
  const learnerId = new mongoose.Types.ObjectId();
  let aggregateCall = 0;
  let observedStaffFilter;

  PlatformCourseActivity.aggregate = async () => {
    aggregateCall += 1;
    return aggregateCall === 1 ? [{ _id: learnerId, xp: 20 }] : [];
  };
  PlatformCourseActivity.find = () => ({
    select() { return this; },
    lean: async () => [],
  });
  PlatformCourseEnrollment.find = () => ({
    select() { return this; },
    lean: async () => [{ learnerId }],
  });
  Staff.find = (filter) => {
    observedStaffFilter = assertSafeMongooseFilter(filter);
    return {
      select() { return this; },
      lean: async () => [{ _id: learnerId, name: 'Amina Learner' }],
    };
  };
  t.after(() => {
    PlatformCourseActivity.aggregate = originals.aggregate;
    PlatformCourseActivity.find = originals.activityFind;
    PlatformCourseEnrollment.find = originals.enrollmentFind;
    Staff.find = originals.staffFind;
  });

  const leaderboard = await getCourseLeaderboard('course-id', learnerId);

  assert.deepEqual(observedStaffFilter, { _id: { $in: [String(learnerId)] } });
  assert.equal(leaderboard.leaderboard[0].name, 'Amina Learner');
  assert.equal(leaderboard.leaderboard[0].isCurrentLearner, true);
});
