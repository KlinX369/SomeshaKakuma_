const assert = require('node:assert/strict');
const test = require('node:test');
const PlatformCourseGradeEvent = require('../models/PlatformCourseGradeEvent');
const { recordGradeEvent } = require('../services/platformCourseGradeHistory');

test('grade history stores a score-only append event using the Nairobi date key', async (t) => {
  const originalCreate = PlatformCourseGradeEvent.create;
  let saved;
  PlatformCourseGradeEvent.create = async (event) => {
    saved = event;
    return event;
  };
  t.after(() => { PlatformCourseGradeEvent.create = originalCreate; });

  const gradedAt = new Date('2026-12-11T00:30:00.000Z');
  await recordGradeEvent({
    courseId: 'course-id',
    learnerId: 'learner-id',
    assignment: { _id: 'assignment-id', title: 'Fractions', maxScore: 20 },
    score: 15,
    gradedAt,
  });

  assert.deepEqual(saved, {
    courseId: 'course-id',
    learnerId: 'learner-id',
    assignmentId: 'assignment-id',
    assignmentTitle: 'Fractions',
    score: 15,
    maxScore: 20,
    gradedAt,
    dateKey: '2026-12-11',
  });
  assert.equal(Object.hasOwn(saved, 'answer'), false);
  assert.equal(Object.hasOwn(saved, 'feedback'), false);
});
