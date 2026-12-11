const assert = require('node:assert/strict');
const test = require('node:test');

const emailModulePath = require.resolve('../utils/sendEmail');
const envKeys = [
  'BREVO_API_KEY',
  'BREVO_SENDER_EMAIL',
  'BREVO_SENDER_NAME',
  'SUPPORT_EMAIL',
  'FRONTEND_URL',
  'EMAIL_BRAND_LOGO_URL',
  'BREVO_SMTP_LOGIN',
  'BREVO_SMTP_KEY',
  'MAILJET_API_KEY',
  'MAILJET_API_SECRET',
  'MAILJET_SENDER_EMAIL',
  'EMAIL_USER',
  'EMAIL_APP_PASSWORD',
];
const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
const originalFetch = global.fetch;

function restoreEnvironment() {
  for (const key of envKeys) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
}

test('Brevo API sends OTP, security, and PDF report emails', async (t) => {
  const requests = [];
  process.env.BREVO_API_KEY = 'test-brevo-api-key';
  process.env.BREVO_SENDER_EMAIL = 'verified-sender@example.test';
  process.env.BREVO_SENDER_NAME = 'SomeshaKakuma Test';
  process.env.SUPPORT_EMAIL = 'support@example.test';
  process.env.FRONTEND_URL = 'https://somesha.example.test';
  delete process.env.EMAIL_BRAND_LOGO_URL;
  process.env.BREVO_SMTP_LOGIN = 'ignored-smtp-login@example.test';
  process.env.BREVO_SMTP_KEY = 'ignored-smtp-key';
  process.env.MAILJET_API_KEY = 'ignored-mailjet-key';
  process.env.MAILJET_API_SECRET = 'ignored-mailjet-secret';
  process.env.MAILJET_SENDER_EMAIL = 'ignored@example.test';
  process.env.EMAIL_USER = 'ignored-gmail@example.test';
  process.env.EMAIL_APP_PASSWORD = 'ignored-gmail-password';
  global.fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, status: 201, json: async () => ({ messageId: 'mock-brevo-message' }) };
  };
  delete require.cache[emailModulePath];
  const email = require(emailModulePath);

  t.after(() => {
    global.fetch = originalFetch;
    restoreEnvironment();
    delete require.cache[emailModulePath];
  });

  await email.sendOTPEmail('learner@example.test', '123456', 'password-reset');
  await email.sendSecurityEmail('staff@example.test', 'Account notice', 'A new device signed in.');

  const pdfBuffer = Buffer.from('%PDF-1.7\nsample\n%%EOF', 'ascii');
  await email.sendReportEmail('guardian@example.test', {
    schoolName: 'Sample School',
    studentName: 'Jordan Student',
    examTitle: 'Term Two Assessment',
    verificationCode: 'ABCD2345',
    pdfBuffer,
    scores: [],
    metrics: {},
  });

  assert.equal(requests.length, 3);
  assert.equal(requests[0].url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(requests[0].options.method, 'POST');
  assert.equal(requests[0].options.headers['api-key'], 'test-brevo-api-key');
  const otp = JSON.parse(requests[0].options.body);
  assert.deepEqual(otp.sender, {
    name: 'SomeshaKakuma Test',
    email: 'verified-sender@example.test',
  });
  assert.deepEqual(otp.to, [{ email: 'learner@example.test' }]);
  assert.match(otp.subject, /password reset code/i);
  assert.match(otp.textContent, /123456/);
  assert.deepEqual(otp.replyTo, { email: 'support@example.test' });
  assert.match(otp.htmlContent, /https:\/\/somesha\.example\.test\/web-app-manifest-512x512\.png/);

  const security = JSON.parse(requests[1].options.body);
  assert.deepEqual(security.to, [{ email: 'staff@example.test' }]);
  assert.match(security.htmlContent, /A new device signed in\./);
  assert.match(security.htmlContent, /alt="SomeshaKakuma logo"/);

  const report = JSON.parse(requests[2].options.body);
  assert.deepEqual(report.sender, {
    name: 'Sample School',
    email: 'verified-sender@example.test',
  });
  assert.deepEqual(report.attachment, [{
    name: report.attachment[0].name,
    content: pdfBuffer.toString('base64'),
  }]);
  assert.match(report.attachment[0].name, /\.pdf$/);
  assert.match(report.htmlContent, /https:\/\/somesha\.example\.test\/web-app-manifest-512x512\.png/);
});

test('SMTP and legacy provider credentials cannot replace the Brevo API key', async (t) => {
  restoreEnvironment();
  delete process.env.BREVO_API_KEY;
  delete process.env.BREVO_SENDER_EMAIL;
  process.env.BREVO_SMTP_LOGIN = 'smtp-login@example.test';
  process.env.BREVO_SMTP_KEY = 'smtp-key';
  process.env.EMAIL_USER = 'legacy-gmail@example.test';
  process.env.EMAIL_APP_PASSWORD = 'legacy-gmail-password';
  let fetchCalled = false;
  global.fetch = async () => {
    fetchCalled = true;
    return { ok: true, status: 201, json: async () => ({}) };
  };
  delete require.cache[emailModulePath];
  const email = require(emailModulePath);

  t.after(() => {
    global.fetch = originalFetch;
    restoreEnvironment();
    delete require.cache[emailModulePath];
  });

  await assert.rejects(
    email.sendOTPEmail('learner@example.test', '123456'),
    /BREVO_API_KEY and BREVO_SENDER_EMAIL/,
  );
  assert.equal(fetchCalled, false);
});
