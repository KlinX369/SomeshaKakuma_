const assert = require('node:assert/strict');
const test = require('node:test');
const axios = require('axios');
const mpesaController = require('../controllers/mpesaController');

const environmentKeys = [
  'MPESA_ENV',
  'MPESA_CONSUMER_KEY',
  'MPESA_CONSUMER_SECRET',
  'MPESA_SHORTCODE',
  'MPESA_PASSKEY',
  'MPESA_CALLBACK_URL',
];

function configureSandbox() {
  process.env.MPESA_ENV = 'sandbox';
  process.env.MPESA_CONSUMER_KEY = 'test-consumer-key';
  process.env.MPESA_CONSUMER_SECRET = 'test-consumer-secret';
  process.env.MPESA_SHORTCODE = '600000';
  process.env.MPESA_PASSKEY = 'test-passkey';
  process.env.MPESA_CALLBACK_URL = 'https://api.example.test/api/mpesa/callback';
}

function restoreEnvironment(originals) {
  environmentKeys.forEach((key) => {
    if (originals[key] === undefined) delete process.env[key];
    else process.env[key] = originals[key];
  });
}

test('configured Daraja sandbox initiates an STK request with the authenticated callback token', async (t) => {
  const originals = Object.fromEntries(environmentKeys.map((key) => [key, process.env[key]]));
  const originalGet = axios.get;
  const originalPost = axios.post;
  configureSandbox();
  let tokenUrl;
  let stkUrl;
  let stkPayload;
  axios.get = async (url) => {
    tokenUrl = url;
    return { data: { access_token: 'sandbox-access-token' } };
  };
  axios.post = async (url, payload) => {
    stkUrl = url;
    stkPayload = payload;
    return {
      data: {
        ResponseCode: '0',
        CheckoutRequestID: 'ws_CO_123',
        MerchantRequestID: 'merchant_123',
        CustomerMessage: 'STK prompt sent.',
      },
    };
  };
  t.after(() => {
    restoreEnvironment(originals);
    axios.get = originalGet;
    axios.post = originalPost;
  });

  const result = await mpesaController.initiateSubscriptionStkPush({
    phone: '254712345678',
    amount: 1200,
    purchaseId: 'purchase1234567890',
    billingPeriod: 'monthly',
    callbackToken: 'a'.repeat(64),
  });

  assert.match(tokenUrl, /^https:\/\/sandbox\.safaricom\.co\.ke\//);
  assert.match(stkUrl, /^https:\/\/sandbox\.safaricom\.co\.ke\/mpesa\/stkpush/);
  assert.equal(stkPayload.Amount, 1200);
  assert.equal(stkPayload.PhoneNumber, '254712345678');
  assert.match(stkPayload.CallBackURL, /callbackToken=a{64}/);
  assert.equal(result.checkoutRequestId, 'ws_CO_123');
  assert.equal(result.message, 'STK prompt sent.');
});

test('invalid Daraja environment is reported as a readiness blocker, not silently sent to sandbox', async (t) => {
  const originals = Object.fromEntries(environmentKeys.map((key) => [key, process.env[key]]));
  configureSandbox();
  process.env.MPESA_ENV = 'live';
  t.after(() => restoreEnvironment(originals));

  const readiness = mpesaController.getDarajaReadiness();

  assert.equal(readiness.ready, false);
  assert.equal(readiness.environment, 'invalid');
  assert.ok(readiness.missingSettings.includes('MPESA_ENV (sandbox or production)'));
});
