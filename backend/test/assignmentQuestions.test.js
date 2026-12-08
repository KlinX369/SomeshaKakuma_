const assert = require('node:assert/strict');
const test = require('node:test');
const {
  gradeObjectiveAnswers,
  normalizeStudentAnswers,
  questionConfigurationError,
  sanitizeAssignmentForStudent,
} = require('../services/assignmentQuestions');

const questionSet = [
  {
    _id: 'single-question',
    type: 'single_choice',
    text: 'Select one.',
    points: 2,
    orderIndex: 0,
    options: [
      { text: 'Incorrect', isCorrect: false },
      { text: 'Correct', isCorrect: true },
    ],
    blankAnswers: [],
  },
  {
    _id: 'multi-question',
    type: 'multiple_choice',
    text: 'Select all correct answers.',
    points: 3,
    orderIndex: 1,
    options: [
      { text: 'First', isCorrect: true },
      { text: 'Second', isCorrect: false },
      { text: 'Third', isCorrect: true },
    ],
    blankAnswers: [],
  },
];

test('student assignment payloads hide answer keys but keep choice and blank counts', () => {
  const safe = sanitizeAssignmentForStudent({
    _id: 'assignment-id',
    questions: [
      ...questionSet,
      {
        _id: 'blank-question',
        type: 'fill_in_blank',
        text: 'Complete both blanks.',
        points: 2,
        options: [],
        blankAnswers: ['first', 'second'],
      },
    ],
  });

  assert.equal(safe.questions[0].options[1].isCorrect, undefined);
  assert.equal(safe.questions[1].options[0].isCorrect, undefined);
  assert.equal(safe.questions[2].blankCount, 2);
  assert.equal(safe.questions[2].blankAnswers, undefined);
});

test('structured answers validate single-choice and multi-select response shapes', () => {
  const normalized = normalizeStudentAnswers(questionSet, [
    { questionId: 'multi-question', selectedOptionIndexes: [2, 0] },
    { questionId: 'single-question', selectedOptionIndexes: [1] },
  ]);

  assert.deepEqual(normalized.map((answer) => answer.questionId), ['single-question', 'multi-question']);
  assert.throws(
    () => normalizeStudentAnswers(questionSet, [
      { questionId: 'single-question', selectedOptionIndexes: [0, 1] },
      { questionId: 'multi-question', selectedOptionIndexes: [0] },
    ]),
    /Choose one option/
  );
  assert.throws(
    () => normalizeStudentAnswers(questionSet, [
      { questionId: 'single-question', selectedOptionIndexes: [1] },
    ]),
    /Answer every question/
  );
});

test('objective assignments are auto-graded only when every key can be checked', () => {
  const answerSet = normalizeStudentAnswers(questionSet, [
    { questionId: 'single-question', selectedOptionIndexes: [1] },
    { questionId: 'multi-question', selectedOptionIndexes: [0, 2] },
  ]);
  assert.deepEqual(gradeObjectiveAnswers(questionSet, answerSet), { score: 5 });

  const partial = normalizeStudentAnswers(questionSet, [
    { questionId: 'single-question', selectedOptionIndexes: [0] },
    { questionId: 'multi-question', selectedOptionIndexes: [0] },
  ]);
  assert.deepEqual(gradeObjectiveAnswers(questionSet, partial), { score: 0 });
  const fillQuestion = [{
    _id: 'fill-question',
    type: 'fill_in_blank',
    points: 2,
    blankAnswers: ['Nairobi', 'Kenya'],
  }];
  const fillAnswers = normalizeStudentAnswers(fillQuestion, [{
    questionId: 'fill-question',
    textAnswers: ['nairobi', 'wrong'],
  }]);
  assert.deepEqual(gradeObjectiveAnswers(fillQuestion, fillAnswers), { score: 1 });
  assert.equal(
    gradeObjectiveAnswers([{ ...questionSet[0], type: 'long_answer' }], [
      { questionId: 'single-question', textAnswer: 'Written response' },
    ]),
    null
  );
});

test('choice question keys must be configured before an assignment can be published', () => {
  assert.match(questionConfigurationError([{
    ...questionSet[0],
    options: questionSet[0].options.map((option) => ({ ...option, isCorrect: false })),
  }]), /Mark the correct answer/);
  assert.match(questionConfigurationError([{
    ...questionSet[0],
    options: questionSet[0].options.map((option) => ({ ...option, isCorrect: true })),
  }]), /exactly one/);
  assert.equal(questionConfigurationError(questionSet), '');
});
