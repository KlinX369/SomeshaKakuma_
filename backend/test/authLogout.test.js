const assert = require('node:assert/strict');
const test = require('node:test');
const Schema = require('../models/Schema');
const authController = require('../controllers/authController');

test('logout reports a database failure instead of claiming the session was invalidated', async (t) => {
  const originalFindById = Schema.findById;
  const originalConsoleError = console.error;
  let clearedCookie = false;
  Schema.findById = () => ({
    select: async () => {
      throw new Error('database connection unavailable');
    },
  });
  console.error = () => {};
  t.after(() => {
    Schema.findById = originalFindById;
    console.error = originalConsoleError;
  });

  const res = {
    clearCookie() { clearedCookie = true; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await authController.logout({ user: { _id: 'user-id' } }, res);

  assert.equal(res.statusCode, 503);
  assert.match(res.body.message, /could not invalidate/i);
  assert.equal(clearedCookie, true);
});
