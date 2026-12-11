const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const PlatformCourseLesson = require('../models/PlatformCourseLesson');
const assertSafeMongooseFilter = require('../test-support/assertSafeMongooseFilter');
const {
  askIndividualLearnerQuestion,
  cosineSimilarity,
  formatLearnerData,
  loadPublishedPdfLessons,
  providerError,
  rankLessonSources,
  splitRagChunks,
} = require('../services/platformCourseAssistantService');

test('platform course RAG chunks text with overlap and keeps lesson citations attached', () => {
  const source = { id: 'lesson-1', title: 'Cell structure', text: 'a'.repeat(2200) };
  const chunks = splitRagChunks([source]);

  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].text.length, 1200);
  assert.equal(chunks[1].text.length, 1150);
  assert.equal(chunks[1].text.slice(0, 150), chunks[0].text.slice(-150));
  assert.equal(chunks[2].id, source.id);
});

test('course RAG cosine similarity safely ranks compatible embedding vectors', () => {
  assert.equal(cosineSimilarity([1, 0], [1, 0]), 1);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([1], [1, 0]), 0);
});

test('course RAG lexical retrieval ranks the lesson that contains the query terms', () => {
  const ranked = rankLessonSources([
    { title: 'Photosynthesis', text: 'Plants convert light into chemical energy.' },
    { title: 'Fractions', text: 'Numerator and denominator describe a rational number.' },
  ], 'How does photosynthesis use light?');

  assert.equal(ranked[0].title, 'Photosynthesis');
});

test('individual Ask AI context includes only learner-visible progress and excludes grading criteria', () => {
  const context = formatLearnerData(
    { name: 'Amina Learner' },
    [{
      course: { _id: 'course-1', title: 'Agriculture', category: 'Farming', level: 'Beginner' },
      lessons: [{ _id: 'lesson-1', title: 'Soil health', chapterTitle: 'Foundations', chapterOrderIndex: 0 }],
      assignments: [{
        _id: 'assignment-1',
        title: 'Soil assessment',
        chapterTitle: 'Foundations',
        chapterOrderIndex: 0,
        maxScore: 10,
        passMark: 6,
        isRequired: true,
        gradingCriteria: 'Hidden marking rubric',
      }],
      enrollment: { completedLessonIds: ['lesson-1'] },
      submissionsByAssignment: new Map([['assignment-1', {
        status: 'graded',
        score: 8,
        feedback: 'Good work.',
      }]]),
      percent: 100,
      completedLessonCount: 1,
      requiredAssignmentCount: 1,
      passedAssignmentCount: 1,
      eligible: true,
    }],
    [{ snapshot: { courseTitle: 'Agriculture' }, issuedAt: new Date('2025-01-02T00:00:00.000Z') }]
  );

  assert.match(context, /Amina Learner/);
  assert.match(context, /Soil health — completed/);
  assert.match(context, /graded 8\/10; passed/);
  assert.match(context, /Agriculture — issued 2025-01-02/);
  assert.doesNotMatch(context, /Hidden marking rubric/);
});

test('individual Ask AI rejects an empty question before loading learner data', async () => {
  await assert.rejects(
    askIndividualLearnerQuestion('learner-id', '   '),
    (error) => error.statusCode === 400 && error.message === 'Question is required.'
  );
});

test('individual Ask AI accepts trusted PDF lesson id filters with sanitizeFilter enabled', async (t) => {
  const originalFind = PlatformCourseLesson.find;
  const lessonId = new mongoose.Types.ObjectId();
  let observedFilter;
  PlatformCourseLesson.find = (filter) => {
    observedFilter = assertSafeMongooseFilter(filter);
    return {
      select() { return this; },
      lean: async () => [],
    };
  };
  t.after(() => { PlatformCourseLesson.find = originalFind; });

  await loadPublishedPdfLessons([lessonId]);

  assert.deepEqual(observedFilter, {
    _id: { $in: [lessonId] },
    isPublished: true,
  });
});

test('course assistant reports exhausted provider credits as a service configuration error', () => {
  const error = providerError({
    status: 429,
    code: 'credit_balance_exhausted',
    message: 'You have no credits remaining.',
  });

  assert.equal(error.statusCode, 503);
  assert.equal(error.code, 'AI_CREDITS_EXHAUSTED');
  assert.match(error.message, /add credits/i);
});
