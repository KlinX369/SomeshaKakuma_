const assert = require('node:assert/strict');
const test = require('node:test');
const {
  dateKeyInNairobi,
  getChapter,
  getCourseUnits,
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
