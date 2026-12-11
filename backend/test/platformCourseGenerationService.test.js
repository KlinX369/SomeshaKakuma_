const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const PlatformCourseGenerationDraft = require('../models/PlatformCourseGenerationDraft');
const {
  getCapabilities,
  getGenerationConfig,
  requestOutline,
  requestChapterContent,
  resumePendingJobs,
} = require('../services/platformCourseGenerationService');

test('course generation remains disabled until its explicit provider gate is enabled', (t) => {
  const previous = process.env.AI_COURSE_GENERATION_ENABLED;
  process.env.AI_COURSE_GENERATION_ENABLED = 'false';
  t.after(() => {
    if (previous === undefined) delete process.env.AI_COURSE_GENERATION_ENABLED;
    else process.env.AI_COURSE_GENERATION_ENABLED = previous;
  });

  const capabilities = getCapabilities();
  assert.equal(capabilities.enabled, false);
  assert.match(capabilities.message, /disabled/i);
  assert.throws(getGenerationConfig, (error) => (
    error.statusCode === 503 && error.code === 'COURSE_GENERATION_DISABLED'
  ));
});

test('pending course-generation jobs resume with sanitizeFilter enabled', async (t) => {
  const previousSanitizeFilter = mongoose.get('sanitizeFilter');
  const originalFind = PlatformCourseGenerationDraft.find;
  mongoose.set('sanitizeFilter', true);
  PlatformCourseGenerationDraft.find = function (filter) {
    const query = originalFind.call(this, filter);
    query.exec = async function () {
      this._castConditions();
      if (this.error()) throw this.error();
      return [];
    };
    return query;
  };
  t.after(() => {
    mongoose.set('sanitizeFilter', previousSanitizeFilter);
    PlatformCourseGenerationDraft.find = originalFind;
  });

  await assert.doesNotReject(resumePendingJobs());
});

test('course generation reports bounded defaults and configurable lower limits', (t) => {
  const keys = [
    'AI_COURSE_GENERATION_ENABLED',
    'AI_API_KEY',
    'OPENAI_API_KEY',
    'OPENROUTER_API_KEY',
    'AI_COURSE_MODEL',
    'AI_COURSE_VISION_MODEL',
    'AI_COURSE_AUDIO_MODEL',
    'AI_COURSE_MAX_PAGES',
    'AI_COURSE_MAX_TEXT_CHARACTERS',
  ];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  t.after(() => {
    keys.forEach((key) => {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    });
  });

  process.env.AI_COURSE_GENERATION_ENABLED = 'true';
  process.env.AI_API_KEY = 'test-course-generation-key';
  process.env.AI_COURSE_MODEL = 'mock-chat-model';
  process.env.AI_COURSE_VISION_MODEL = 'mock-vision-model';
  process.env.AI_COURSE_AUDIO_MODEL = 'mock-audio-model';
  delete process.env.OPENAI_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.AI_COURSE_MAX_PAGES;
  delete process.env.AI_COURSE_MAX_TEXT_CHARACTERS;

  const defaults = getGenerationConfig();
  assert.equal(defaults.maxPages, 500);
  assert.equal(defaults.maxTextCharacters, 500000);
  assert.equal(defaults.audioModel, 'mock-audio-model');

  process.env.AI_COURSE_MAX_PAGES = '200';
  process.env.AI_COURSE_MAX_TEXT_CHARACTERS = '200000';
  const configured = getGenerationConfig();
  assert.equal(configured.maxPages, 200);
  assert.equal(configured.maxTextCharacters, 200000);
  assert.equal(getCapabilities().maxTextCharacters, 200000);
});

test('course outline requests omit unsupported sampling parameters', async () => {
  let request;
  const config = {
    model: 'mock-model',
    client: {
      chat: {
        completions: {
          create: async (payload) => {
            request = payload;
            return {
              choices: [{
                message: {
                  content: JSON.stringify({
                    metadata: {},
                    chapters: [{ title: 'Foundations', pageStart: 1, pageEnd: 1 }],
                  }),
                },
              }],
            };
          },
        },
      },
    },
  };

  const result = await requestOutline(config, [{
    globalPage: 1,
    text: 'Foundational course material with enough text to be readable.',
    readable: true,
  }]);

  assert.equal(request.model, 'mock-model');
  assert.equal(Object.hasOwn(request, 'temperature'), false);
  assert.equal(result.chapters[0].title, 'Foundations');
});

test('large course outlines are analyzed in model-sized batches', async () => {
  const requests = [];
  const config = {
    model: 'mock-model',
    client: {
      chat: {
        completions: {
          create: async (payload) => {
            requests.push(payload);
            const batch = JSON.parse(payload.messages[1].content);
            const chapters = batch.pages[0].page === 1
              ? [{ title: 'Foundations', pageStart: 1, pageEnd: 10 }]
              : [{ title: 'Applications', pageStart: 11, pageEnd: 11 }];
            return {
              choices: [{
                message: {
                  content: JSON.stringify({ metadata: {}, chapters }),
                },
              }],
            };
          },
        },
      },
    },
  };
  const pages = Array.from({ length: 11 }, (_, index) => ({
    globalPage: index + 1,
    text: 'x'.repeat(3000),
    readable: true,
  }));

  const result = await requestOutline(config, pages);

  assert.equal(requests.length, 2);
  assert.ok(requests.every((request) => !Object.hasOwn(request, 'temperature')));
  assert.deepEqual(result.chapters.map(({ title, pageStart, pageEnd }) => [title, pageStart, pageEnd]), [
    ['Foundations', 1, 10],
    ['Applications', 11, 11],
  ]);
});

test('large chapter sources are summarized in bounded batches before drafting', async () => {
  const requests = [];
  const config = {
    model: 'mock-model',
    client: {
      chat: {
        completions: {
          create: async (payload) => {
            requests.push(payload);
            const systemMessage = payload.messages[0].content;
            const content = systemMessage.startsWith('Summarize')
              ? { summary: 'A concise summary of the source facts.' }
              : {
                lesson: {
                  title: 'Foundations',
                  textContent: 'A complete lesson based on the source.',
                  completionQuestion: 'Name one core fact.',
                  completionAnswer: 'A core fact',
                },
                assignments: [{
                  title: 'Check understanding',
                  gradingCriteria: 'Accurate explanation',
                  answerKey: 'The core fact is stated accurately.',
                }],
              };
            return { choices: [{ message: { content: JSON.stringify(content) } }] };
          },
        },
      },
    },
  };
  const pages = Array.from({ length: 11 }, (_, index) => ({
    globalPage: index + 1,
    text: 'x'.repeat(3000),
    readable: true,
  }));

  const result = await requestChapterContent(config, {
    title: 'Foundations',
    pageStart: 1,
    pageEnd: 11,
    assignmentCount: 1,
    difficulty: 'Beginner',
  }, pages);

  assert.equal(requests.length, 3);
  assert.match(requests[2].messages[1].content, /sourceSummaries/);
  assert.equal(result.lesson.title, 'Foundations');
  assert.equal(result.assignments.length, 1);
});
