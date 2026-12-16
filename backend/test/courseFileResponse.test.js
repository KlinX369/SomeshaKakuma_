const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Writable } = require('node:stream');
const { once } = require('node:events');
const test = require('node:test');
const PDFDocument = require('pdfkit');
const { parseByteRange, sendCourseFile } = require('../services/courseFileResponse');
const {
  resolveCourseFilePath,
  resolveStorageKey,
} = require('../services/platformCourseFileStorage');

async function writeMockPdf(filePath, code, targetSize) {
  const document = new PDFDocument({ compress: false });
  const output = fs.createWriteStream(filePath);
  document.pipe(output);
  document.fontSize(12).text(`Generated course fixture ${code}`);
  document.end();
  await once(output, 'finish');

  const original = await fs.promises.readFile(filePath);
  const eof = original.lastIndexOf(Buffer.from('%%EOF'));
  const paddingLength = Math.max(0, targetSize - original.length - 3);
  if (paddingLength) {
    const padding = Buffer.concat([
      Buffer.from('\n%'),
      Buffer.alloc(paddingLength, 0x20),
      Buffer.from('\n'),
    ]);
    await fs.promises.writeFile(filePath, Buffer.concat([
      original.subarray(0, eof),
      padding,
      original.subarray(eof),
    ]));
  }
}

function createWritableResponse() {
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
  response.body = () => Buffer.concat(chunks);
  return response;
}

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

test('generated PDFs of varied sizes stream byte ranges without buffering whole files', async (t) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'course-file-sizes-'));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));

  const fixtures = [
    { code: 'SMALL-101', targetSize: 4 * 1024 },
    { code: 'MEDIUM-202', targetSize: 256 * 1024 },
    { code: 'LARGE-303', targetSize: 2 * 1024 * 1024 },
  ];

  for (const fixture of fixtures) {
    const filePath = path.join(directory, `${fixture.code}.pdf`);
    await writeMockPdf(filePath, fixture.code, fixture.targetSize);
    const file = await fs.promises.readFile(filePath);

    assert.ok(file.length >= fixture.targetSize);
    assert.ok(file.subarray(0, 8).toString().startsWith('%PDF-1.'));
    if (typeof Promise.withResolvers === 'function') {
      const { extractPdfText } = require('../services/platformCourseAssistantService');
      assert.match(await extractPdfText(filePath), new RegExp(fixture.code));
    }

    const start = Math.floor(file.length / 2);
    const end = start + 127;
    const response = createWritableResponse();
    await new Promise((resolve, reject) => {
      response.once('finish', resolve);
      response.once('error', reject);
      sendCourseFile({ method: 'GET', headers: { range: `bytes=${start}-${end}` } }, response, filePath, 'application/pdf', `${fixture.code}.pdf`);
    });

    assert.equal(response.statusCode, 206, fixture.code);
    assert.equal(response.headers['content-range'], `bytes ${start}-${end}/${file.length}`);
    assert.deepEqual(response.body(), file.subarray(start, end + 1));
  }
});

test('image and video fixtures return native-media byte ranges and MIME types', async (t) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'course-media-ranges-'));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));

  const fixtures = [
    { name: 'lesson-image.png', mimeType: 'image/png', signature: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
    { name: 'lesson-video.mp4', mimeType: 'video/mp4', signature: Buffer.from('00000018ftypmp42') },
  ];

  for (const fixture of fixtures) {
    const filePath = path.join(directory, fixture.name);
    const file = Buffer.concat([fixture.signature, Buffer.alloc(64 * 1024, 0x41)]);
    await fs.promises.writeFile(filePath, file);
    const response = createWritableResponse();
    await new Promise((resolve, reject) => {
      response.once('finish', resolve);
      response.once('error', reject);
      sendCourseFile({ method: 'GET', headers: { range: 'bytes=8-39' } }, response, filePath, fixture.mimeType, fixture.name);
    });

    assert.equal(response.statusCode, 206, fixture.name);
    assert.equal(response.headers['content-type'], fixture.mimeType);
    assert.equal(response.headers['content-range'], `bytes 8-39/${file.length}`);
    assert.deepEqual(response.body(), file.subarray(8, 40));
  }
});
