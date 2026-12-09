const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const {
  getLocalMaterialPath,
  getProtectedMaterialUrl,
  parseAutoLessonOutline,
  parseStudyGuide,
  getAiConfig,
} = require('../services/courseRagService');

const schoolId = '64b000000000000000000001';
const instructorId = '64b000000000000000000002';
const materialUrl = (school, instructor, file) => (
  `http://localhost:5000/uploads/materials/${school}/${instructor}/${file}`
);

test('resolves a course file only inside its school and instructor directory', () => {
  assert.equal(
    getLocalMaterialPath(materialUrl(schoolId, instructorId, 'lesson.pdf'), schoolId, instructorId),
    path.resolve(__dirname, '..', 'uploads', 'materials', schoolId, instructorId, 'lesson.pdf')
  );
});

test('rejects course files belonging to another school', () => {
  assert.throws(
    () => getLocalMaterialPath(materialUrl('64b000000000000000000003', instructorId, 'lesson.pdf'), schoolId, instructorId),
    /belong to this school and instructor/
  );
});

test('rejects course files belonging to another instructor', () => {
  assert.throws(
    () => getLocalMaterialPath(materialUrl(schoolId, '64b000000000000000000004', 'lesson.pdf'), schoolId, instructorId),
    /belong to this school and instructor/
  );
});

test('rejects encoded traversal from a course file path', () => {
  assert.throws(
    () => getLocalMaterialPath(materialUrl(schoolId, instructorId, '%2e%2e%2fprivate.pdf'), schoolId, instructorId),
    /belong to this school and instructor|path is invalid/
  );
});

test('normalizes stored course URLs to a same-backend path', () => {
  assert.equal(
    getProtectedMaterialUrl(`https://untrusted.example/uploads/materials/${schoolId}/${instructorId}/lesson.pdf`, schoolId, instructorId),
    `/uploads/materials/${schoolId}/${instructorId}/lesson.pdf`
  );
  assert.throws(
    () => getProtectedMaterialUrl('https://untrusted.example/api/auth/admin/users', schoolId, instructorId),
    /belong to this school and instructor/
  );
});

test('parses a generated study summary and bounds the flashcard set', () => {
  const cards = Array.from({ length: 25 }, (_, index) => ({
    question: `Question ${index + 1}`,
    answer: `Answer ${index + 1}`,
  }));
  const result = parseStudyGuide(JSON.stringify({ summary: 'A short summary.', flashcards: cards }));

  assert.equal(result.summary, 'A short summary.');
  assert.equal(result.flashcards.length, 20);
  assert.deepEqual(result.flashcards[0], { question: 'Question 1', answer: 'Answer 1' });
});

test('rejects an incomplete generated study guide rather than saving empty flashcards', () => {
  assert.throws(
    () => parseStudyGuide(JSON.stringify({ summary: 'A summary.', flashcards: [{ question: 'Q', answer: 'A' }] })),
    /incomplete study guide/
  );
});

test('parses AutoLessons chapters and subtopics in their generated teaching order', () => {
  const result = parseAutoLessonOutline(JSON.stringify({
    chapters: [
      {
        title: 'Foundations',
        description: 'Core concepts',
        subtopics: [
          { title: 'Key terms', learningObjective: 'Define core terms' },
          { title: 'Principles' },
        ],
      },
      { title: 'Applications', subtopics: [{ title: 'Case studies' }] },
    ],
  }));

  assert.deepEqual(result.chapters.map(({ title, orderIndex }) => [title, orderIndex]), [
    ['Foundations', 0],
    ['Applications', 1],
  ]);
  assert.deepEqual(result.chapters[0].subtopics.map(({ title, orderIndex }) => [title, orderIndex]), [
    ['Key terms', 0],
    ['Principles', 1],
  ]);
  assert.equal(result.chapters[0].subtopics[0].learningObjective, 'Define core terms');
});

test('rejects AutoLessons responses without usable chapters', () => {
  assert.throws(
    () => parseAutoLessonOutline(JSON.stringify({ chapters: [{ title: '  ', subtopics: [] }] })),
    /did not find any chapters/
  );
});

test('AutoLessons configuration does not require an embedding model', () => {
  const keys = ['AI_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY', 'AI_CHAT_MODEL', 'AI_MODEL', 'AI_BASE_URL', 'AI_EMBEDDING_MODEL', 'AI_EMBEDDING_DIMENSIONS'];
  const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    process.env.AI_API_KEY = 'test-provider-key';
    process.env.AI_CHAT_MODEL = 'test-chat-model';
    delete process.env.OPENAI_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.AI_MODEL;
    delete process.env.AI_BASE_URL;
    delete process.env.AI_EMBEDDING_MODEL;
    delete process.env.AI_EMBEDDING_DIMENSIONS;
    assert.equal(getAiConfig({ requireEmbeddings: false }).chatModel, 'test-chat-model');
    assert.throws(() => getAiConfig(), /AI_EMBEDDING_MODEL/);
  } finally {
    keys.forEach((key) => {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    });
  }
});
