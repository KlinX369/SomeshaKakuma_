const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { hasValidFileSignature, matchesUploadType } = require('../middleware/upload');

test('public uploads reject active web formats and MIME/extension mismatches', () => {
  assert.equal(matchesUploadType('avatar.png', 'image/png'), true);
  assert.equal(matchesUploadType('payload.html', 'text/html'), false);
  assert.equal(matchesUploadType('payload.svg', 'image/svg+xml'), false);
  assert.equal(matchesUploadType('payload.png', 'text/html'), false);
});

test('upload signature validation rejects HTML disguised as an image', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'somesha-upload-test-'));
  const filePath = path.join(directory, 'image.png');
  await fs.writeFile(filePath, '<html><script>alert(1)</script></html>');
  t.after(() => fs.rm(directory, { recursive: true, force: true }));

  assert.equal(await hasValidFileSignature(filePath, 'image/png'), false);
});

test('upload signature validation accepts PNG image data', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'somesha-upload-test-'));
  const filePath = path.join(directory, 'image.png');
  await fs.writeFile(filePath, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));

  assert.equal(await hasValidFileSignature(filePath, 'image/png'), true);
});
