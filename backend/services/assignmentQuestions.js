function badRequest(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function sanitizeAssignmentForStudent(assignment) {
  return {
    ...assignment,
    questions: (Array.isArray(assignment.questions) ? assignment.questions : []).map((question) => ({
      _id: String(question._id),
      type: question.type,
      text: question.text,
      points: question.points,
      options: (Array.isArray(question.options) ? question.options : [])
        .map((option) => ({ text: option.text })),
      ...(question.type === 'fill_in_blank'
        ? { blankCount: Math.max(1, question.blankAnswers?.length || 0) }
        : {}),
      orderIndex: question.orderIndex,
    })),
  };
}

function questionConfigurationError(questions) {
  for (const [index, question] of questions.entries()) {
    if (!['single_choice', 'multiple_choice'].includes(question.type)) continue;
    const options = Array.isArray(question.options) ? question.options : [];
    const correctCount = options.filter((option) => option.isCorrect).length;
    if (options.length < 2) {
      return `Question ${index + 1} needs at least two answer options.`;
    }
    if (correctCount === 0) {
      return `Mark the correct answer for question ${index + 1}.`;
    }
    if (question.type === 'single_choice' && correctCount !== 1) {
      return `Single-choice question ${index + 1} must have exactly one correct answer.`;
    }
  }
  return '';
}

function normalizeStudentAnswers(questions, input) {
  if (!Array.isArray(input)) throw badRequest('Answers must be provided as a list.');
  if (input.length !== questions.length) {
    throw badRequest('Answer every question before submitting.');
  }

  const answersByQuestion = new Map();
  for (const answer of input) {
    const questionId = String(answer?.questionId || '');
    if (!questionId || answersByQuestion.has(questionId)) {
      throw badRequest('Each question must have exactly one answer.');
    }
    answersByQuestion.set(questionId, answer);
  }

  return questions.map((question, questionIndex) => {
    const questionId = String(question._id);
    const answer = answersByQuestion.get(questionId);
    if (!answer) throw badRequest('Answer every question before submitting.');

    if (question.type === 'single_choice' || question.type === 'multiple_choice') {
      const selected = answer.selectedOptionIndexes;
      if (!Array.isArray(selected) || selected.some((index) => (
        !Number.isInteger(index) || index < 0 || index >= question.options.length
      ))) {
        throw badRequest(`Choose valid options for question ${questionIndex + 1}.`);
      }
      const uniqueSelections = [...new Set(selected)];
      const requiredCount = question.type === 'single_choice' ? 1 : null;
      if (
        uniqueSelections.length !== selected.length
        || (requiredCount && selected.length !== requiredCount)
        || (!requiredCount && selected.length === 0)
      ) {
        throw badRequest(`Choose ${requiredCount ? 'one option' : 'at least one option'} for question ${questionIndex + 1}.`);
      }
      return {
        questionId: question._id,
        textAnswer: '',
        textAnswers: [],
        selectedOptionIndexes: uniqueSelections,
      };
    }

    if (question.type === 'fill_in_blank') {
      const expectedCount = Math.max(1, question.blankAnswers?.length || 0);
      const values = answer.textAnswers;
      if (
        !Array.isArray(values)
        || values.length !== expectedCount
        || values.some((value) => typeof value !== 'string' || !value.trim() || value.length > 20000)
      ) {
        throw badRequest(`Complete all ${expectedCount} blank${expectedCount === 1 ? '' : 's'} in question ${questionIndex + 1}.`);
      }
      return {
        questionId: question._id,
        textAnswer: '',
        textAnswers: values.map((value) => value.trim()),
        selectedOptionIndexes: [],
      };
    }

    const textAnswer = typeof answer.textAnswer === 'string' ? answer.textAnswer.trim() : '';
    if (!textAnswer || textAnswer.length > 20000) {
      throw badRequest(`Enter an answer for question ${questionIndex + 1}.`);
    }
    return {
      questionId: question._id,
      textAnswer,
      textAnswers: [],
      selectedOptionIndexes: [],
    };
  });
}

function gradeObjectiveAnswers(questions, answers) {
  if (!questions.length || questions.some((question) => (
    !['single_choice', 'multiple_choice', 'fill_in_blank'].includes(question.type)
  ))) return null;

  const answersByQuestion = new Map(answers.map((answer) => [String(answer.questionId), answer]));
  let score = 0;

  for (const question of questions) {
    const answer = answersByQuestion.get(String(question._id));
    if (!answer) return null;

    if (question.type === 'single_choice' || question.type === 'multiple_choice') {
      const correct = question.options
        .map((option, index) => option.isCorrect ? index : -1)
        .filter((index) => index >= 0);
      if (!correct.length || (question.type === 'single_choice' && correct.length !== 1)) return null;
      const selected = [...answer.selectedOptionIndexes].sort((a, b) => a - b);
      const expected = correct.sort((a, b) => a - b);
      if (
        selected.length === expected.length
        && selected.every((optionIndex, index) => optionIndex === expected[index])
      ) score += Number(question.points) || 0;
      continue;
    }

    const expected = question.blankAnswers || [];
    if (
      expected.length === 0
      || expected.length !== answer.textAnswers.length
      || expected.some((value) => !String(value || '').trim())
    ) return null;

    const correctCount = expected.reduce((count, value, index) => (
      String(value).trim().toLocaleLowerCase()
        === String(answer.textAnswers[index]).trim().toLocaleLowerCase()
        ? count + 1
        : count
    ), 0);
    score += (Number(question.points) || 0) * (correctCount / expected.length);
  }

  return { score: Math.round(score * 100) / 100 };
}

module.exports = {
  gradeObjectiveAnswers,
  normalizeStudentAnswers,
  questionConfigurationError,
  sanitizeAssignmentForStudent,
};
