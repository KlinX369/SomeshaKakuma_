const assert = require('node:assert/strict');
const test = require('node:test');
const nodemailer = require('nodemailer');

const emailModulePath = require.resolve('../utils/sendEmail');
const envKeys = ['MAILJET_API_KEY', 'MAILJET_API_SECRET', 'MAILJET_SENDER_EMAIL', 'EMAIL_USER', 'EMAIL_APP_PASSWORD'];
const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
const originalFetch = global.fetch;
const originalCreateTransport = nodemailer.createTransport;

test('Mailjet is the primary sender for OTP and report emails, with SMTP as fallback', async (context) => {
  const requests = [];
  const smtpMessages = [];
  process.env.MAILJET_API_KEY = 'test-api-key';
  process.env.MAILJET_API_SECRET = 'test-api-secret';
  process.env.MAILJET_SENDER_EMAIL = 'verified-sender@example.test';
  delete process.env.EMAIL_USER;
  delete process.env.EMAIL_APP_PASSWORD;
  global.fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, status: 200, json: async () => ({ Messages: [{ Status: 'success' }] }) };
  };
  delete require.cache[emailModulePath];
  const mailjetOnly = require(emailModulePath);

  context.after(() => {
    nodemailer.createTransport = originalCreateTransport;
    global.fetch = originalFetch;
    for (const key of envKeys) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
    delete require.cache[emailModulePath];
  });

  await mailjetOnly.sendOTPEmail('learner@example.test', '123456');
  assert.equal(requests[0].url, 'https://api.mailjet.com/v3.1/send');
  assert.equal(requests[0].options.headers.Authorization.startsWith('Basic '), true);
  const otpPayload = JSON.parse(requests[0].options.body).Messages[0];
  assert.equal(otpPayload.From.Email, 'verified-sender@example.test');
  assert.deepEqual(otpPayload.To, [{ Email: 'learner@example.test' }]);
  assert.match(otpPayload.TextPart, /123456/);

  const pdfBuffer = Buffer.from('%PDF-1.7\nsample\n%%EOF', 'ascii');
  await mailjetOnly.sendReportEmail('guardian@example.test', {
    schoolName: 'Sample School',
    studentName: 'Jordan Student',
    examTitle: 'Term Two Assessment',
    verificationCode: 'ABCD2345',
    pdfBuffer,
    scores: [],
    metrics: {},
  });
  const reportPayload = JSON.parse(requests[1].options.body).Messages[0];
  assert.equal(reportPayload.Attachments[0].ContentType, 'application/pdf');
  assert.equal(Buffer.from(reportPayload.Attachments[0].Base64Content, 'base64').toString(), pdfBuffer.toString());

  process.env.EMAIL_USER = 'smtp@example.test';
  process.env.EMAIL_APP_PASSWORD = 'smtp-test-password';
  nodemailer.createTransport = () => ({
    sendMail: async (message) => {
      smtpMessages.push(message);
      return { messageId: 'smtp-fallback' };
    },
  });
  global.fetch = async () => ({ ok: false, status: 503 });
  delete require.cache[emailModulePath];
  const mailjetAndSmtp = require(emailModulePath);
  await mailjetAndSmtp.sendOTPEmail('learner@example.test', '654321');
  assert.equal(smtpMessages.length, 1);
  assert.equal(smtpMessages[0].to, 'learner@example.test');
});
