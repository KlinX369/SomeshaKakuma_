const test = require('node:test');
const assert = require('node:assert/strict');
const nodemailer = require('nodemailer');

const originalCreateTransport = nodemailer.createTransport;
const sentMessages = [];
nodemailer.createTransport = () => ({
  sendMail: async (message) => {
    sentMessages.push(message);
    return { messageId: 'mock-report-message' };
  },
});

process.env.EMAIL_USER = 'reports@example.test';
process.env.EMAIL_APP_PASSWORD = 'not-a-real-password';
const emailModulePath = require.resolve('../utils/sendEmail');
delete require.cache[emailModulePath];
const { sendReportEmail } = require(emailModulePath);

test('report email sends the generated PDF as an application/pdf attachment', async (context) => {
  context.after(() => {
    nodemailer.createTransport = originalCreateTransport;
    delete require.cache[emailModulePath];
    delete process.env.EMAIL_USER;
    delete process.env.EMAIL_APP_PASSWORD;
  });
  const pdfBuffer = Buffer.from('%PDF-1.7\nmock-generated-report\n%%EOF', 'ascii');

  await sendReportEmail('guardian@example.test', {
    schoolName: 'Sample School',
    studentName: 'Jordan Student',
    examTitle: 'Term Two Assessment',
    verificationCode: 'SK-ABCDEF012345-0123456789ABCDEF0123456789ABCDEF',
    pdfBuffer,
    scores: [],
    metrics: {},
  });

  assert.equal(sentMessages.length, 1);
  assert.equal(sentMessages[0].to, 'guardian@example.test');
  assert.equal(sentMessages[0].attachments.length, 1);
  assert.match(sentMessages[0].attachments[0].filename, /\.pdf$/);
  assert.equal(sentMessages[0].attachments[0].contentType, 'application/pdf');
  assert.equal(sentMessages[0].attachments[0].contentDisposition, 'attachment');
  assert.deepEqual(sentMessages[0].attachments[0].content, pdfBuffer);
});
