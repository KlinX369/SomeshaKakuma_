const assert = require('node:assert/strict');
const test = require('node:test');
const controller = require('../controllers/aiController');

const configKeys = ['AI_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY', 'AI_BASE_URL', 'AI_CHAT_MODEL', 'AI_MODEL'];

test('general student AI accepts OpenAI credentials and configured model names', (t) => {
  const original = Object.fromEntries(configKeys.map((key) => [key, process.env[key]]));
  t.after(() => configKeys.forEach((key) => {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }));
  process.env.OPENAI_API_KEY = 'test-openai-key';
  process.env.AI_CHAT_MODEL = 'test-chat-model';
  delete process.env.AI_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.AI_BASE_URL;

  assert.deepEqual(controller.getChatConfig(), {
    apiKey: 'test-openai-key',
    model: 'test-chat-model',
    baseURL: undefined,
  });
});

test('general student AI reports missing provider configuration instead of returning mock data', (t) => {
  const original = Object.fromEntries(configKeys.map((key) => [key, process.env[key]]));
  t.after(() => configKeys.forEach((key) => {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }));
  configKeys.forEach((key) => { delete process.env[key]; });

  assert.throws(
    () => controller.getChatConfig(),
    (error) => error.statusCode === 503 && error.code === 'AI_NOT_CONFIGURED'
  );
});

test('AI provider errors are mapped to safe, actionable responses', () => {
  assert.equal(controller.providerFailure({ status: 401 }).code, 'AI_AUTH_ERROR');
  assert.equal(controller.providerFailure({ status: 429 }).status, 429);
  assert.equal(controller.providerFailure({ status: 404 }).code, 'AI_MODEL_UNAVAILABLE');
});

test('AI credit exhaustion is distinguished from temporary provider rate limits', () => {
  const failure = controller.providerFailure({
    status: 429,
    code: 'insufficient_quota',
    message: 'You exceeded your current quota.',
  });

  assert.equal(failure.status, 503);
  assert.equal(failure.code, 'AI_CREDITS_EXHAUSTED');
  assert.match(failure.message, /restore billing|provider account/i);
});
