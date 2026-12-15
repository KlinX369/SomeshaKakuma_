const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Writable } = require('node:stream');
const test = require('node:test');
const { parseByteRange, sendCourseFile } = require('../services/courseFileResponse');
const {
  resolveCourseFilePath,
  resolveStorageKey,
} = require('../services/platformCourseFileStorage');

test('course file byte ranges support standard PDF viewer requests', () => {
  assert.deepEqual(parseByteRange('bytes=0-999', 5000), { start: 0, end: 999 });
  assert.deepEqual(parseByteRange('bytes=4000-', 5000), { start: 4000, end: 4999 });
  assert.deepEqual(parseByteRange('bytes=-100', 5000), { start: 4900, end: 4999 });
  assert.deepEqual(parseByteRange('bytes=-100', 50), { start: 0, end: 49 });
});

test('course file byte ranges reject invalid and out-of-bounds requests', () => {
  assert.equal(parseByteRange('bytes=5000-', 5000), false);
  assert.equal(parseByteRange('bytes=20-10', 5000), false);
  assert.equal(parseByteRange('bytes=0-1,3-4', 5000), false);
  assert.equal(parseByteRange('bytes=-0', 5000), false);
});

test('course file storage keys remain inside the configured course root', () => {
  assert.throws(() => resolveStorageKey('../outside.pdf'), /invalid/i);
  assert.throws(() => resolveStorageKey('/absolute/file.pdf'), /invalid/i);
  const resolved = resolveCourseFilePath(
    { storageProvider: 'local', storageKey: 'course-id/file.pdf' },
    'course-id'
  );
  assert.match(resolved, /course-id[/\\]file\.pdf$/);
});

test('course file responses stream a requested byte range with 206 headers', async (t) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'course-file-response-'));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'lesson.pdf');
  await fs.promises.writeFile(filePath, Buffer.from('0123456789'));

  const chunks = [];
  const response = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(chunk);
      callback();
    },
  });
  response.statusCode = 200;
  response.headers = {};
  response.setHeader = (name, value) => { response.headers[name.toLowerCase()] = value; };
  response.status = (code) => {
    response.statusCode = code;
    return response;
  };

  await new Promise((resolve, reject) => {
    response.once('finish', resolve);
    response.once('error', reject);
    sendCourseFile({
      method: 'GET',
      headers: { range: 'bytes=2-5' },
    }, response, filePath, 'application/pdf', 'lesson.pdf');
  });

  assert.equal(response.statusCode, 206);
  assert.equal(response.headers['content-range'], 'bytes 2-5/10');
  assert.equal(response.headers['content-length'], 4);
  assert.equal(Buffer.concat(chunks).toString(), '2345');
});
