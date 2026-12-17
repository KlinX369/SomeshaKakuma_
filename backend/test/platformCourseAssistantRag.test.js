const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const PlatformCourseLesson = require('../models/PlatformCourseLesson');
const assertSafeMongooseFilter = require('../test-support/assertSafeMongooseFilter');
const {
  askIndividualLearnerQuestion,
  cosineSimilarity,
  formatLearnerData,
  getFreeFallbackModels,
  isOpenRouterBaseURL,
  loadPublishedPdfLessons,
  normalizeEmbeddingModel,
  providerError,
  rankLessonSources,
  retrieveRelevantSources,
  selectApiKey,
  createChatCompletion,
  splitRagChunks,
} = require('../services/platformCourseAssistantService');

test('platform course RAG chunks text with overlap and keeps lesson citations attached', () => {
  const source = { id: 'lesson-1', title: 'Cell structure', text: 'a'.repeat(2200) };
  const chunks = splitRagChunks([source]);

  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].text.length, 1200);
  assert.equal(chunks[1].text.length, 1150);
  assert.equal(chunks[1].text.slice(0, 150), chunks[0].text.slice(-150));
  assert.equal(chunks[2].id, source.id);
});

test('course RAG cosine similarity safely ranks compatible embedding vectors', () => {
  assert.equal(cosineSimilarity([1, 0], [1, 0]), 1);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([1], [1, 0]), 0);
});

test('course RAG lexical retrieval ranks the lesson that contains the query terms', () => {
  const ranked = rankLessonSources([
    { title: 'Photosynthesis', text: 'Plants convert light into chemical energy.' },
    { title: 'Fractions', text: 'Numerator and denominator describe a rational number.' },
  ], 'How does photosynthesis use light?');

  assert.equal(ranked[0].title, 'Photosynthesis');
});

test('individual Ask AI context includes only learner-visible progress and excludes grading criteria', () => {
  const context = formatLearnerData(
    { name: 'Amina Learner' },
    [{
      course: { _id: 'course-1', title: 'Agriculture', category: 'Farming', level: 'Beginner' },
      lessons: [{ _id: 'lesson-1', title: 'Soil health', chapterTitle: 'Foundations', chapterOrderIndex: 0 }],
      assignments: [{
        _id: 'assignment-1',
        title: 'Soil assessment',
        chapterTitle: 'Foundations',
        chapterOrderIndex: 0,
        maxScore: 10,
        passMark: 6,
        isRequired: true,
        gradingCriteria: 'Hidden marking rubric',
      }],
      enrollment: { completedLessonIds: ['lesson-1'] },
      submissionsByAssignment: new Map([['assignment-1', {
        status: 'graded',
        score: 8,
        feedback: 'Good work.',
      }]]),
      percent: 100,
      completedLessonCount: 1,
      requiredAssignmentCount: 1,
      passedAssignmentCount: 1,
      eligible: true,
    }],
    [{ snapshot: { courseTitle: 'Agriculture' }, issuedAt: new Date('2025-01-02T00:00:00.000Z') }]
  );

  assert.match(context, /Amina Learner/);
  assert.match(context, /Soil health — completed/);
  assert.match(context, /graded 8\/10; passed/);
  assert.match(context, /Agriculture — issued 2025-01-02/);
  assert.doesNotMatch(context, /Hidden marking rubric/);
});

test('individual Ask AI rejects an empty question before loading learner data', async () => {
  await assert.rejects(
    askIndividualLearnerQuestion('learner-id', '   '),
    (error) => error.statusCode === 400 && error.message === 'Question is required.'
  );
});

test('individual Ask AI accepts trusted PDF lesson id filters with sanitizeFilter enabled', async (t) => {
  const originalFind = PlatformCourseLesson.find;
  const lessonId = new mongoose.Types.ObjectId();
  let observedFilter;
  PlatformCourseLesson.find = (filter) => {
    observedFilter = assertSafeMongooseFilter(filter);
    return {
      select() { return this; },
      lean: async () => [],
    };
  };
  t.after(() => { PlatformCourseLesson.find = originalFind; });

  await loadPublishedPdfLessons([lessonId]);

  assert.deepEqual(observedFilter, {
    _id: { $in: [lessonId] },
    isPublished: true,
  });
});

test('course assistant reports exhausted provider credits as a service configuration error', () => {
  const error = providerError({
    status: 429,
    code: 'credit_balance_exhausted',
    message: 'You have no credits remaining.',
  });

  assert.equal(error.statusCode, 503);
  assert.equal(error.code, 'AI_CREDITS_EXHAUSTED');
  assert.match(error.message, /add credits/i);
});

test('course assistant recognizes OpenRouter insufficient-credit responses', () => {
  const error = providerError({
    status: 402,
    error: { code: 402, message: 'Insufficient credits' },
  });

  assert.equal(error.statusCode, 503);
  assert.equal(error.code, 'AI_CREDITS_EXHAUSTED');
});

test('course assistant identifies OpenRouter spend-limit responses', () => {
  const error = providerError({
    status: 403,
    error: { message: 'Spend limit reached' },
  });

  assert.equal(error.statusCode, 503);
  assert.equal(error.code, 'AI_CREDITS_EXHAUSTED');
});

test('OpenRouter credentials take precedence when using its endpoint', (t) => {
  const names = ['AI_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY'];
  const originalValues = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  t.after(() => {
    names.forEach((name) => {
      if (originalValues[name] === undefined) delete process.env[name];
      else process.env[name] = originalValues[name];
    });
  });

  process.env.AI_API_KEY = 'generic-test-key';
  process.env.OPENAI_API_KEY = 'openai-test-key';
  process.env.OPENROUTER_API_KEY = 'router-test-key';

  assert.equal(selectApiKey(true), 'router-test-key');
  assert.equal(selectApiKey(false), 'generic-test-key');
});

test('OpenRouter embedding aliases and free fallback models are normalized safely', () => {
  assert.equal(isOpenRouterBaseURL('https://openrouter.ai/api/v1'), true);
  assert.equal(isOpenRouterBaseURL('https://api.openai.com/v1'), false);
  assert.equal(
    normalizeEmbeddingModel('text-embedding-3-small', true),
    'openai/text-embedding-3-small'
  );
  assert.equal(normalizeEmbeddingModel('text-embedding-3-small', false), 'text-embedding-3-small');
  assert.deepEqual(getFreeFallbackModels('', 'deepseek/deepseek-v3.2'), ['openrouter/free']);
  assert.deepEqual(
    getFreeFallbackModels('qwen/model:free,openrouter/free', 'deepseek/deepseek-v3.2'),
    ['qwen/model:free', 'openrouter/free']
  );
  assert.throws(
    () => getFreeFallbackModels('anthropic/claude-sonnet', 'deepseek/deepseek-v3.2'),
    (error) => error.code === 'AI_FALLBACK_MODEL_NOT_FREE'
  );
});

test('OpenRouter chat calls carry free-only fallbacks and preserve the original prompt', async () => {
  let request;
  const config = {
    client: {
      chat: {
        completions: {
          create: async (body) => {
            request = body;
            return { model: 'qwen/model:free' };
          },
        },
      },
    },
    fallbackModels: ['openrouter/free'],
  };
  const messages = [{ role: 'system', content: 'Keep the learning assistant role.' }];
  const originalInfo = console.info;
  console.info = () => {};
  try {
    await createChatCompletion(config, {
      model: 'deepseek/deepseek-v3.2',
      messages,
    });
  } finally {
    console.info = originalInfo;
  }

  assert.equal(request.model, 'deepseek/deepseek-v3.2');
  assert.deepEqual(request.models, ['openrouter/free']);
  assert.equal(request.messages, messages);
});

test('RAG falls back to logged lexical retrieval when embeddings are unavailable', async (t) => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  t.after(() => {
    console.warn = originalWarn;
  });

  const sources = [
    { id: 'lesson-1', title: 'Photosynthesis', text: 'Plants use sunlight and chlorophyll.' },
    { id: 'lesson-2', title: 'Fractions', text: 'A numerator and denominator describe a fraction.' },
  ];
  const results = await retrieveRelevantSources(sources, 'How does photosynthesis use sunlight?', {
    embeddingModel: 'openai/text-embedding-3-small',
    dimensions: 1536,
    client: {
      embeddings: {
        create: async () => {
          const error = new Error('Insufficient credits');
          error.status = 402;
          throw error;
        },
      },
    },
  });

  assert.equal(results[0].title, 'Photosynthesis');
  assert.equal(warnings[0][0], '[AI RAG EMBEDDINGS UNAVAILABLE; USING LEXICAL RETRIEVAL]');
  assert.equal(warnings[0][1].status, 402);
});
