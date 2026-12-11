const assert = require('node:assert/strict');
const test = require('node:test');
const {
  distributeScore,
  gradeSubmission,
  normalizeGradingProviderError,
  parseGradeResponse,
  splitSubmissionIntoChunks,
} = require('../services/platformCourseAutoGrader');

test('splits long submissions at word boundaries without losing their text', () => {
  const answer = `${'word '.repeat(700)}end`;
  const chunks = splitSubmissionIntoChunks(answer, 1000);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.length <= 1000));
  assert.equal(chunks.join(' ').replace(/\s+/g, ' ').trim(), answer.replace(/\s+/g, ' ').trim());
});

test('distributes the full maximum score across chunks', () => {
  const budgets = distributeScore(17, ['short', 'a longer response']);
  assert.equal(budgets.reduce((sum, score) => sum + score, 0), 17);
  assert.ok(budgets.every((score) => Number.isSafeInteger(score) && score >= 0));
});

test('accepts only complete integer scores within each chunk budget', () => {
  assert.deepEqual(
    parseGradeResponse(JSON.stringify({
      chunkScores: [
        { index: 1, score: 3, feedback: 'Clear explanation.' },
        { index: 2, score: 4, feedback: 'Good example.' },
      ],
    }), [3, 4]),
    [
      { score: 3, feedback: 'Clear explanation.' },
      { score: 4, feedback: 'Good example.' },
    ]
  );
  assert.throws(
    () => parseGradeResponse(JSON.stringify({ chunkScores: [{ index: 1, score: 5 }] }), [4]),
    /outside the allowed marking range/
  );
  assert.throws(
    () => parseGradeResponse(JSON.stringify({ chunkScores: [{ index: 1, score: 2 }] }), [2, 2]),
    /incomplete score response/
  );
});

test('reports missing AI configuration instead of returning a fabricated grade', async () => {
  const names = ['AI_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY', 'AI_CHAT_MODEL', 'AI_MODEL'];
  const original = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  names.forEach((name) => { delete process.env[name]; });
  try {
    await assert.rejects(
      gradeSubmission({
        assignment: { title: 'Task', instructions: 'Explain the result', maxScore: 10 },
        answer: 'A complete answer.',
      }),
      (error) => error.code === 'COURSE_GRADING_NOT_CONFIGURED' && error.statusCode === 503
    );
  } finally {
    names.forEach((name) => {
      if (original[name] === undefined) delete process.env[name];
      else process.env[name] = original[name];
    });
  }
});

test('classifies exhausted AI credits while preserving the admin-review fallback message', () => {
  const error = normalizeGradingProviderError({
    status: 429,
    code: 'credit_balance_exhausted',
    message: 'You have no credits remaining.',
  });

  assert.equal(error.statusCode, 503);
  assert.equal(error.code, 'COURSE_GRADING_CREDITS_EXHAUSTED');
  assert.match(error.message, /administrator review/i);
  const unrelated = new Error('Temporary provider outage.');
  assert.equal(normalizeGradingProviderError(unrelated), unrelated);
});
