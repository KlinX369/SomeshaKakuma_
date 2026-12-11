const assert = require('node:assert/strict');
const test = require('node:test');
const { createGoogleOAuthState, verifyGoogleOAuthState } = require('../services/googleOAuthState');

test('Google OAuth state must match the browser cookie and have a valid signature', () => {
  const secret = 'test-secret-with-sufficient-entropy';
  const state = createGoogleOAuthState(secret);

  assert.equal(verifyGoogleOAuthState(state, state, secret), true);
  assert.equal(verifyGoogleOAuthState(state, `${state}x`, secret), false);
  assert.equal(verifyGoogleOAuthState(`${state}x`, state, secret), false);
  assert.equal(verifyGoogleOAuthState(state, state, 'different-secret'), false);
  assert.equal(verifyGoogleOAuthState(state, '', secret), false);
});
