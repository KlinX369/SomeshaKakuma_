const test = require('node:test');
const assert = require('node:assert/strict');

const originalFetch = global.fetch;
const originalEnv = {
  BREVO_API_KEY: process.env.BREVO_API_KEY,
  BREVO_SENDER_EMAIL: process.env.BREVO_SENDER_EMAIL,
  BREVO_SENDER_NAME: process.env.BREVO_SENDER_NAME,
};
const sentMessages = [];
global.fetch = async (url, options) => {
  sentMessages.push({ url, options });
  return { ok: true, status: 201, json: async () => ({ messageId: 'mock-report-message' }) };
};

process.env.BREVO_API_KEY = 'not-a-real-api-key';
process.env.BREVO_SENDER_EMAIL = 'reports@example.test';
process.env.BREVO_SENDER_NAME = 'SomeshaKakuma';
const emailModulePath = require.resolve('../utils/sendEmail');
delete require.cache[emailModulePath];
const { sendReportEmail } = require(emailModulePath);

test('report email sends the generated PDF as an application/pdf attachment', async (context) => {
  context.after(() => {
    global.fetch = originalFetch;
    delete require.cache[emailModulePath];
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const pdfBuffer = Buffer.from('%PDF-1.7\nmock-generated-report\n%%EOF', 'ascii');

  await sendReportEmail('guardian@example.test', {
    schoolName: 'Sample School',
    studentName: 'Jordan Student',
    examTitle: 'Term Two Assessment',
    verificationCode: 'ABCD2345',
    pdfBuffer,
    scores: [],
    metrics: {},
  });

  assert.equal(sentMessages.length, 1);
  assert.equal(sentMessages[0].url, 'https://api.brevo.com/v3/smtp/email');
  const message = JSON.parse(sentMessages[0].options.body);
  assert.deepEqual(message.to, [{ email: 'guardian@example.test' }]);
  assert.equal(message.attachment.length, 1);
  assert.match(message.attachment[0].name, /\.pdf$/);
  assert.equal(Buffer.from(message.attachment[0].content, 'base64').toString(), pdfBuffer.toString());
});
