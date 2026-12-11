const crypto = require('crypto');

function cleanText(value, maxLength) {
  return String(value || '').trim().slice(0, maxLength);
}

function normalizeLessonAnswer(value) {
  return String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function createLessonCompletionCheck(questionValue, answerValue) {
  const question = cleanText(questionValue, 1000);
  const answer = normalizeLessonAnswer(answerValue);
  if (!question || answer.length < 8 || answer.length > 200) {
    const error = new Error('Each lesson needs a completion question and an answer of 8 to 200 characters.');
    error.statusCode = 400;
    throw error;
  }
  const salt = crypto.randomBytes(16);
  return {
    completionQuestion: question,
    completionAnswerSalt: salt.toString('hex'),
    completionAnswerHash: crypto.scryptSync(answer, salt, 32).toString('hex'),
  };
}

function answerMatchesLesson(answerValue, saltHex, hashHex) {
  if (!/^[a-f0-9]{32}$/i.test(String(saltHex || '')) || !/^[a-f0-9]{64}$/i.test(String(hashHex || ''))) {
    return false;
  }
  const answer = normalizeLessonAnswer(answerValue);
  if (answer.length < 1 || answer.length > 200) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(answer, Buffer.from(saltHex, 'hex'), 32);
  return crypto.timingSafeEqual(actual, expected);
}

module.exports = {
  createLessonCompletionCheck,
  answerMatchesLesson,
};
