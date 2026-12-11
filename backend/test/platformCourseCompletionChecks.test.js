const assert = require('node:assert/strict');
const test = require('node:test');
const {
  answerMatchesLesson,
  createLessonCompletionCheck,
} = require('../services/platformCourseCompletionChecks');

test('lesson completion answers are normalized and stored as salted hashes', () => {
  const check = createLessonCompletionCheck(' What is the key idea? ', '  Course   design  ');

  assert.equal(check.completionQuestion, 'What is the key idea?');
  assert.match(check.completionAnswerSalt, /^[a-f0-9]{32}$/);
  assert.match(check.completionAnswerHash, /^[a-f0-9]{64}$/);
  assert.equal(answerMatchesLesson('COURSE design', check.completionAnswerSalt, check.completionAnswerHash), true);
  assert.equal(answerMatchesLesson('A different response', check.completionAnswerSalt, check.completionAnswerHash), false);
});

test('lesson completion checks reject answers outside the existing length limits', () => {
  assert.throws(() => createLessonCompletionCheck('Question?', 'short'), {
    message: 'Each lesson needs a completion question and an answer of 8 to 200 characters.',
  });
  assert.equal(answerMatchesLesson('answer', 'invalid', 'invalid'), false);
});
