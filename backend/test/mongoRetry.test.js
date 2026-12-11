const assert = require('node:assert/strict');
const test = require('node:test');
const { isTransientMongoError, withMongoRetry } = require('../utils/mongoRetry');

test('retries transient connection resets and returns the recovered database result', async () => {
  let attempts = 0;
  const result = await withMongoRetry(async () => {
    attempts += 1;
    if (attempts < 3) {
      const error = new Error('Connection reset');
      error.code = 'ECONNRESET';
      throw error;
    }
    return 'connected';
  });

  assert.equal(result, 'connected');
  assert.equal(attempts, 3);
});

test('does not retry non-transient database errors', async () => {
  let attempts = 0;
  const error = new Error('Validation failed');

  await assert.rejects(withMongoRetry(async () => {
    attempts += 1;
    throw error;
  }), (caught) => caught === error);

  assert.equal(attempts, 1);
  assert.equal(isTransientMongoError({ name: 'MongoNetworkError' }), true);
  assert.equal(isTransientMongoError(error), false);
});
