const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const bcrypt = require('bcrypt');
const Schema = require('../models/Schema');
const TrustedDevice = require('../models/TrustedDevice');
const controller = require('../controllers/authController');
const assertSafeMongooseFilter = require('../test-support/assertSafeMongooseFilter');

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
  cookie(name, value, options) {
    this.cookieValue = { name, value, options };
    return this;
  },
});

test('trusted device cookie issued after OTP bypasses OTP on the next login', async (t) => {
  const originals = {
    nodeEnv: process.env.NODE_ENV,
    jwtSecret: process.env.JWT_SECRET,
    schemaFindOne: Schema.findOne,
    bcryptCompare: bcrypt.compare,
    trustedFind: TrustedDevice.find,
    trustedFindOne: TrustedDevice.findOne,
    trustedDeleteMany: TrustedDevice.deleteMany,
    trustedCreate: TrustedDevice.create,
  };
  process.env.NODE_ENV = 'production';
  process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';

  const user = {
    _id: '507f1f77bcf86cd799439011',
    email: 'instructor@example.org',
    name: 'Instructor',
    role: 'instructor',
    password: 'stored-hash',
    isActive: true,
    isVerified: true,
    sessionVersion: 0,
    otpHash: crypto.createHash('sha256').update('123456').digest('hex'),
    otpExpiry: new Date(Date.now() + 60_000),
    otpPurpose: 'authentication',
    otpAttempts: 0,
    async save() {},
  };
  Schema.findOne = () => ({ select: async () => user });
  bcrypt.compare = async () => true;
  let activeDeviceFilter;
  TrustedDevice.find = (filter) => {
    activeDeviceFilter = filter;
    return {
      sort() { return this; },
      select() { return this; },
      lean: async () => Array.from({ length: 11 }, (_, index) => ({ _id: `device-${index}` })),
    };
  };
  let expiredDeviceFilter;
  TrustedDevice.deleteMany = async (filter) => {
    expiredDeviceFilter = filter;
  };
  let trustedDevice;
  TrustedDevice.create = async (value) => { trustedDevice = value; };
  let trustedFilter;
  TrustedDevice.findOne = async (filter) => {
    trustedFilter = filter;
    assertSafeMongooseFilter(filter);
    return { async save() {} };
  };
  t.after(() => {
    if (originals.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originals.nodeEnv;
    if (originals.jwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originals.jwtSecret;
    Schema.findOne = originals.schemaFindOne;
    bcrypt.compare = originals.bcryptCompare;
    TrustedDevice.find = originals.trustedFind;
    TrustedDevice.findOne = originals.trustedFindOne;
    TrustedDevice.deleteMany = originals.trustedDeleteMany;
    TrustedDevice.create = originals.trustedCreate;
  });

  const verificationResponse = response();
  await controller.verifyOTP({
    body: { email: user.email, otp: '123456', trustDevice: true },
    get: () => 'Test Browser',
  }, verificationResponse);

  assert.equal(verificationResponse.statusCode, 200);
  const safeActiveDeviceFilter = assertSafeMongooseFilter(activeDeviceFilter);
  assert.deepEqual({
    ...safeActiveDeviceFilter,
    expiresAt: null,
  }, {
    userId: user._id,
    expiresAt: null,
  });
  assert.ok(safeActiveDeviceFilter.expiresAt.$gt instanceof Date);
  assert.deepEqual(assertSafeMongooseFilter(expiredDeviceFilter), {
    _id: { $in: ['device-9', 'device-10'] },
  });
  assert.equal(verificationResponse.cookieValue.options.httpOnly, true);
  assert.equal(verificationResponse.cookieValue.options.secure, true);
  assert.equal(verificationResponse.cookieValue.options.sameSite, 'none');
  assert.equal(
    trustedDevice.tokenHash,
    crypto.createHash('sha256').update(verificationResponse.cookieValue.value).digest('hex')
  );

  const loginResponse = response();
  await controller.loginStaff({
    body: { email: user.email, password: 'correct-password' },
    cookies: { [verificationResponse.cookieValue.name]: verificationResponse.cookieValue.value },
    get: () => 'Test Browser',
    ip: '127.0.0.1',
  }, loginResponse);

  assert.equal(loginResponse.statusCode, 200);
  assert.equal(loginResponse.body.requiresOTP, undefined);
  const safeTrustedFilter = assertSafeMongooseFilter(trustedFilter);
  assert.deepEqual({
    ...safeTrustedFilter,
    expiresAt: null,
  }, {
    userId: user._id,
    tokenHash: crypto.createHash('sha256').update(verificationResponse.cookieValue.value).digest('hex'),
    expiresAt: null,
  });
  assert.ok(safeTrustedFilter.expiresAt.$gt instanceof Date);
});
