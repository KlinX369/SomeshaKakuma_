const assert = require('node:assert/strict');
const test = require('node:test');
const {
  COURSE_GENERATION_MIME_TYPES,
  courseGenerationTypes,
  hasCourseGenerationSignature,
} = require('../services/courseGenerationFileTypes');
const {
  MAX_FILE_SIZE,
  MAX_SOURCE_FILES,
} = require('../middleware/courseGenerationUpload');

test('course generation upload defaults match the selected high capacity profile', () => {
  assert.equal(MAX_SOURCE_FILES, 30);
  assert.equal(MAX_FILE_SIZE, 100 * 1024 * 1024);
});

test('course generation accepts the selected document, CSV, text, image, audio, and video formats', () => {
  ['.pdf', '.docx', '.pptx', '.csv', '.txt', '.md', '.png', '.jpg', '.webp', '.mp3', '.wav', '.m4a', '.mp4', '.webm', '.mov', '.mkv']
    .forEach((extension) => assert.ok(courseGenerationTypes[extension], `${extension} should be accepted`));
  assert.ok(COURSE_GENERATION_MIME_TYPES.includes('application/vnd.openxmlformats-officedocument.wordprocessingml.document'));
  assert.ok(COURSE_GENERATION_MIME_TYPES.includes('video/mp4'));
  assert.ok(COURSE_GENERATION_MIME_TYPES.includes('audio/mpeg'));
  assert.ok(COURSE_GENERATION_MIME_TYPES.includes('text/csv'));
});

test('course generation validates signatures for newly accepted office, text, and media formats', () => {
  const zipHeader = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);
  const mp4Header = Buffer.from('0000ftypisom');
  const wavHeader = Buffer.from('RIFF0000WAVE');
  const markdown = Buffer.from('# Course notes\n', 'utf8');
  const csv = Buffer.from('name,topic\nAmina,Fractions\n', 'utf8');

  assert.equal(
    hasCourseGenerationSignature(zipHeader, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
    true
  );
  assert.equal(
    hasCourseGenerationSignature(zipHeader, 'application/vnd.openxmlformats-officedocument.presentationml.presentation'),
    true
  );
  assert.equal(hasCourseGenerationSignature(mp4Header, 'video/mp4'), true);
  assert.equal(hasCourseGenerationSignature(wavHeader, 'audio/wav'), true);
  assert.equal(hasCourseGenerationSignature(markdown, 'text/markdown'), true);
  assert.equal(hasCourseGenerationSignature(csv, 'text/csv'), true);
  assert.equal(hasCourseGenerationSignature(Buffer.from([0xc3, 0x28]), 'text/csv'), false);
  assert.equal(hasCourseGenerationSignature(markdown, 'video/mp4'), false);
});
