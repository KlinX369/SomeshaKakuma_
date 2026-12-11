const crypto = require('crypto');
const jwt = require('jsonwebtoken');

function createGoogleOAuthState(secret) {
  return jwt.sign(
    { provider: 'google', n: crypto.randomBytes(16).toString('hex') },
    secret,
    { expiresIn: '10m' }
  );
}

function verifyGoogleOAuthState(state, cookieState, secret) {
  if (typeof state !== 'string' || typeof cookieState !== 'string' || !state || !cookieState) {
    return false;
  }
  const stateBuffer = Buffer.from(state);
  const cookieBuffer = Buffer.from(cookieState);
  if (stateBuffer.length !== cookieBuffer.length || !crypto.timingSafeEqual(stateBuffer, cookieBuffer)) {
    return false;
  }
  try {
    return jwt.verify(state, secret).provider === 'google';
  } catch {
    return false;
  }
}

module.exports = { createGoogleOAuthState, verifyGoogleOAuthState };
