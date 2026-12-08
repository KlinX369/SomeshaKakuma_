const crypto = require('crypto');
const VerifiedDocument = require('../models/VerifiedDocument');

const HASH_PATTERN = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;
const VERIFICATION_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function signingKey() {
  const key = process.env.DOCUMENT_SIGNING_SECRET || process.env.JWT_SECRET;
  if (!key || key.length < 32) {
    const error = new Error('Document verification signing is not configured.');
    error.statusCode = 503;
    throw error;
  }
  return key;
}

function sanitizeSnapshot(value, depth = 0) {
  if (depth > 8) throw new Error('Document data is too deeply nested.');
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (value.length > 2000) throw new Error('Document text fields may not exceed 2,000 characters.');
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Document data contains an invalid number.');
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length > 300) throw new Error('Document lists may not contain more than 300 items.');
    return value.map((item) => sanitizeSnapshot(item, depth + 1));
  }
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    const keys = Object.keys(value);
    if (keys.length > 100) throw new Error('Document sections may not contain more than 100 fields.');
    const clean = {};
    for (const key of keys) {
      if (!/^[A-Za-z][A-Za-z0-9 _-]{0,80}$/.test(key)) {
        throw new Error('Document field names contain unsupported characters.');
      }
      clean[key] = sanitizeSnapshot(value[key], depth + 1);
    }
    return clean;
  }
  throw new Error('Document data must contain only plain text, numbers, arrays, and objects.');
}

function signatureFor(document) {
  const payload = {
    schoolId: String(document.schoolId),
    documentType: document.documentType,
    issuedAt: new Date(document.issuedAt).toISOString(),
    verificationCodeHash: document.verificationCodeHash,
    verificationCodeVersion: Number(document.verificationCodeVersion || 1),
    snapshot: document.snapshot,
  };
  return crypto.createHmac('sha256', signingKey()).update(stableStringify(payload)).digest('hex');
}

function generateVerificationCode() {
  signingKey();
  return Array.from({ length: 8 }, () => (
    VERIFICATION_ALPHABET[crypto.randomInt(VERIFICATION_ALPHABET.length)]
  )).join('');
}

async function issueVerifiedDocument({ schoolId, issuerId, documentType, snapshot }) {
  const cleanSnapshot = sanitizeSnapshot(snapshot);
  const serialized = stableStringify(cleanSnapshot);
  if (Buffer.byteLength(serialized, 'utf8') > 100 * 1024) {
    const error = new Error('Verified documents may not exceed 100 KB.');
    error.statusCode = 413;
    throw error;
  }
  const verificationCode = generateVerificationCode();
  const verificationCodeHash = crypto.createHash('sha256').update(verificationCode).digest('hex');
  const document = new VerifiedDocument({
    schoolId,
    issuerId,
    documentType,
    verificationCodeHash,
    verificationCodeVersion: 2,
    snapshot: cleanSnapshot,
    issuedAt: new Date(),
  });
  document.signature = signatureFor(document);
  await document.save();
  return {
    document,
    verificationCode,
    verificationUrl: `${String(process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '')}/?verify=${verificationCode}`,
  };
}

function verifySignature(document) {
  const expected = Buffer.from(signatureFor(document), 'hex');
  const actual = Buffer.from(String(document.signature || ''), 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

module.exports = {
  HASH_PATTERN,
  generateVerificationCode,
  issueVerifiedDocument,
  signatureFor,
  verifySignature,
  sanitizeSnapshot,
};
