const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const test = require('node:test');
const { execFileSync } = require('node:child_process');
const PDFDocument = require('pdfkit');
const { OfficeGenerator } = require('officeparser');
const { createCanvas } = require('@napi-rs/canvas');
const {
  extractImageSource,
  extractCsvSource,
  extractMediaSource,
  extractOfficeSource,
  extractPresentationPages,
  extractPlainTextSource,
  extractPdfSource,
  splitTextIntoSourcePages,
} = require('../services/platformCourseGenerationService');
const { extractPdfText } = require('../services/platformCourseAssistantService');
const { extractPdfPages } = require('../services/courseRagService');

async function writePdf(filePath, text) {
  const document = new PDFDocument();
  const output = fs.createWriteStream(filePath);
  document.pipe(output);
  document.fontSize(12).text(text);
  document.end();
  await once(output, 'finish');
}

function createWavBuffer(durationSeconds = 1) {
  const sampleRate = 8000;
  const samples = sampleRate * durationSeconds;
  const dataLength = samples * 2;
  const buffer = Buffer.alloc(44 + dataLength);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataLength, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataLength, 40);
  return buffer;
}

function createMockVisionConfig() {
  const calls = [];
  return {
    calls,
    config: {
      model: 'mock-text-model',
      visionModel: 'mock-vision-model',
      maxPages: 10,
      client: {
        chat: {
          completions: {
            create: async (request) => {
              calls.push(request);
              return {
                choices: [{
                  message: {
                    content: JSON.stringify({
                      text: 'Mocked text extracted from the source page.',
                      readable: true,
                      warning: '',
                    }),
                  },
                }],
              };
            },
          },
        },
      },
    },
  };
}

test('PDF text extraction completes and cleans up its loading task', async (t) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'course-generation-pdf-'));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'mock-course.pdf');
  await writePdf(filePath, 'This is readable mock course material for a PDF test.');

  const result = await extractPdfSource({
    sourceId: 'mock-pdf-source',
    fileName: 'mock-course.pdf',
    filePath,
  }, 4, { maxPages: 10 }, 10);

  assert.equal(result.pageCount, 1);
  assert.equal(result.pages[0].globalPage, 4);
  assert.equal(result.pages[0].readable, true);
  assert.match(result.pages[0].text, /readable mock course material/);
});

test('platform course assistant extracts PDF text and cleans up its loading task', async (t) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'course-assistant-pdf-'));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'mock-course.pdf');
  await writePdf(filePath, 'Mock PDF text for the course assistant.');

  const result = await extractPdfText(filePath);

  assert.match(result, /Mock PDF text for the course assistant/);
});

test('course RAG extracts PDF pages and cleans up its loading task', async (t) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'course-rag-pdf-'));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'mock-course.pdf');
  await writePdf(filePath, 'Mock PDF text for course study materials.');
  const buffer = await fs.promises.readFile(filePath);

  const result = await extractPdfPages(buffer);

  assert.deepEqual(result.map((page) => page.page), [1]);
  assert.match(result[0].text, /Mock PDF text for course study materials/);
});

test('DOCX sources are parsed and split into reviewable source pages', async (t) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'course-generation-docx-'));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'mock-course.docx');
  const generated = await OfficeGenerator.generate({
    type: 'md',
    metadata: {},
    content: [{ type: 'paragraph', text: 'Mock DOCX course content for extraction.' }],
    attachments: [],
    warnings: [],
  }, 'docx');
  await fs.promises.writeFile(filePath, Buffer.from(generated.value));

  const result = await extractOfficeSource({
    sourceId: 'mock-docx-source',
    fileName: 'mock-course.docx',
    filePath,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }, 1, { maxTextCharacters: 500000 }, 500);

  assert.equal(result.pageCount, 1);
  assert.match(result.pages[0].text, /Mock DOCX course content/);
});

test('PowerPoint content is grouped by slide with source slide references preserved', () => {
  const result = extractPresentationPages({
    content: [
      {
        type: 'slide',
        metadata: { slideNumber: 4 },
        children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Mock slide content.' }] }],
      },
      {
        type: 'slide',
        metadata: { slideNumber: 5 },
        children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Second slide content.' }] }],
      },
    ],
  }, { sourceId: 'mock-pptx-source' }, 12, 10);

  assert.deepEqual(result.pages.map((page) => [page.globalPage, page.sourcePage]), [[12, 4], [13, 5]]);
  assert.match(result.pages[0].text, /Mock slide content/);
});

test('plain text sources are UTF-8 decoded and bounded into source pages', async (t) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'course-generation-text-'));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'mock-course.md');
  const content = `Chapter 1\n${'learning material '.repeat(400)}`;
  await fs.promises.writeFile(filePath, content, 'utf8');

  const result = await extractPlainTextSource({
    sourceId: 'mock-text-source',
    fileName: 'mock-course.md',
    filePath,
  }, 1, { maxTextCharacters: 500000 }, 500);

  assert.ok(result.pageCount > 1);
  assert.ok(result.pages.every((page) => page.text.length <= 3000));
  assert.match(result.pages.map((page) => page.text).join(' '), /Chapter 1/);
});

test('CSV sources preserve quoted fields and escaped quotes as reviewable records', async (t) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'course-generation-csv-'));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'mock-course.csv');
  await fs.promises.writeFile(filePath, '\uFEFFname,topic,note\r\n"Amina, N.","Fractions","She said ""hello""."\r\nMusa,Algebra,Ready\r\n', 'utf8');

  const result = await extractCsvSource({
    sourceId: 'mock-csv-source',
    fileName: 'mock-course.csv',
    filePath,
  }, 7, { maxTextCharacters: 500000 }, 500);

  assert.equal(result.pageCount, 1);
  assert.equal(result.pages[0].globalPage, 7);
  assert.equal(result.pages[0].sourcePage, 1);
  assert.match(result.pages[0].text, /Record 1/);
  assert.match(result.pages[0].text, /name: Amina, N\./);
  assert.match(result.pages[0].text, /note: She said "hello"\./);
  assert.match(result.pages[0].text, /Record 2/);
});

test('CSV sources reject malformed quoting and ambiguous headers', async (t) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'course-generation-csv-'));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const malformedPath = path.join(directory, 'malformed.csv');
  const duplicatePath = path.join(directory, 'duplicate.csv');
  await fs.promises.writeFile(malformedPath, 'name,topic\n"Unclosed,Topic\n', 'utf8');
  await fs.promises.writeFile(duplicatePath, 'name,name\nAmina,Musa\n', 'utf8');

  await assert.rejects(
    extractCsvSource({
      sourceId: 'malformed',
      fileName: 'malformed.csv',
      filePath: malformedPath,
    }, 1, { maxTextCharacters: 500000 }, 500),
    (error) => error.statusCode === 400 && error.code === 'COURSE_CSV_INVALID'
  );
  await assert.rejects(
    extractCsvSource({
      sourceId: 'duplicate',
      fileName: 'duplicate.csv',
      filePath: duplicatePath,
    }, 1, { maxTextCharacters: 500000 }, 500),
    (error) => error.statusCode === 400 && error.code === 'COURSE_CSV_INVALID'
  );
});

test('source text splitting rejects content beyond the remaining page capacity', () => {
  assert.throws(
    () => splitTextIntoSourcePages('A'.repeat(6001), { sourceId: 'source' }, 1, 2),
    (error) => error.statusCode === 413 && error.code === 'COURSE_SOURCE_PAGE_LIMIT'
  );
});

test('audio sources are segmented by FFmpeg and sent to the configured transcription model', async (t) => {
  try {
    const ffmpegPath = process.env.FFMPEG_PATH || 'ffmpeg';
    execFileSync(ffmpegPath, ['-version'], { timeout: 5000, windowsHide: true, stdio: 'ignore' });
  } catch (_error) {
    t.skip('FFmpeg is not installed or FFMPEG_PATH is not configured.');
    return;
  }
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'course-generation-audio-'));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'mock-audio.wav');
  await fs.promises.writeFile(filePath, createWavBuffer());
  const calls = [];
  const config = {
    audioModel: 'mock-audio-model',
    maxPages: 500,
    maxTextCharacters: 500000,
    client: {
      audio: {
        transcriptions: {
          create: async ({ file, model }) => {
            const audioChunks = [];
            for await (const chunk of file) audioChunks.push(chunk);
            calls.push({ model, bytes: Buffer.concat(audioChunks).length });
            return { text: 'Mocked audio lesson transcript.' };
          },
        },
      },
    },
  };

  const result = await extractMediaSource({
    sourceId: 'mock-audio-source',
    fileName: 'mock-audio.wav',
    filePath,
    mimeType: 'audio/wav',
  }, 1, config, 500);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].model, 'mock-audio-model');
  assert.ok(calls[0].bytes > 0);
  assert.match(result.pages[0].text, /Mocked audio lesson transcript/);
});

test('scanned PDF pages are rendered and transcribed using the mock vision client', async (t) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'course-generation-scanned-pdf-'));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'mock-scanned.pdf');
  await writePdf(filePath, 'OCR');
  const mock = createMockVisionConfig();

  const result = await extractPdfSource({
    sourceId: 'mock-scanned-source',
    fileName: 'mock-scanned.pdf',
    filePath,
  }, 1, mock.config, 10);

  assert.equal(mock.calls.length, 1);
  assert.equal(mock.calls[0].model, 'mock-vision-model');
  assert.equal(result.pages[0].readable, true);
  assert.match(result.pages[0].text, /Mocked text extracted/);
});

test('image pages are normalized and transcribed using the mock vision client', async (t) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'course-generation-image-'));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'mock-course.png');
  const canvas = createCanvas(320, 180);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, 320, 180);
  context.fillStyle = '#111111';
  context.font = '20px sans-serif';
  context.fillText('Mock course image', 15, 50);
  await fs.promises.writeFile(filePath, canvas.toBuffer('image/png'));
  const mock = createMockVisionConfig();

  const result = await extractImageSource({
    sourceId: 'mock-image-source',
    fileName: 'mock-course.png',
    filePath,
    mimeType: 'image/png',
  }, 7, mock.config);

  assert.equal(mock.calls.length, 1);
  assert.equal(mock.calls[0].model, 'mock-vision-model');
  assert.equal(result.pages[0].globalPage, 7);
  assert.equal(result.pages[0].sourcePage, 1);
  assert.equal(result.pages[0].readable, true);
  assert.match(result.pages[0].text, /Mocked text extracted/);
});
