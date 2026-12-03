const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const {
  getLocalMaterialPath,
  getProtectedMaterialUrl,
  parseStudyGuide,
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
