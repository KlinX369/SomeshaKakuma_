'use strict';
const nodemailer = require('nodemailer');

const emailUser = String(process.env.EMAIL_USER || '').trim();
const emailAppPassword = process.env.EMAIL_APP_PASSWORD;
const supportEmail = String(process.env.SUPPORT_EMAIL || '').trim();

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: emailUser, pass: emailAppPassword },
});

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function assertEmailConfiguration() {
  if (!emailUser || !emailAppPassword) {
    throw new Error('Missing EMAIL_USER / EMAIL_APP_PASSWORD');
  }
}

async function sendOTPEmail(email, otp, purpose = 'authentication') {
  assertEmailConfiguration();

  const isPasswordReset = purpose === 'password-reset';
  const subject = isPasswordReset
    ? 'Your SomeshaKakuma password reset code'
    : 'Your SomeshaKakuma verification code';
  const title = isPasswordReset
    ? 'Reset your SomeshaKakuma password'
    : 'Verify your SomeshaKakuma account';
  const description = isPasswordReset
    ? 'Use this code to verify your identity and continue resetting your password.'
    : 'Use this code to complete your authentication request.';
  const safeOtp = escapeHtml(otp);

  try {
    await transporter.sendMail({
      from: `"SomeshaKakuma" <${emailUser}>`,
      ...(supportEmail ? { replyTo: supportEmail } : {}),
      to: email,
      subject,
      text: `${subject}: ${otp}\n\nExpires in 10 minutes. Never share this code.\nIf you did not request it, ignore this email.`,
      html: `<!doctype html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
  <main style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden">
    <header style="padding:24px;border-bottom:1px solid #e2e8f0;font-size:22px;font-weight:800">Somesha<span style="color:#2563eb">Kakuma</span></header>
    <section style="padding:28px 24px">
      <p style="font-size:11px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#64748b">${isPasswordReset ? 'Password reset' : 'Account security'}</p>
      <h1 style="font-size:24px;margin:8px 0 12px">${title}</h1>
      <p style="line-height:1.7;color:#475569">${description}</p>
      <div style="margin:22px 0;padding:22px;text-align:center;border:1px solid #e2e8f0;border-radius:12px;background:#f8fafc">
        <div style="font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:#64748b">Verification code</div>
        <div style="font-size:32px;font-weight:800;letter-spacing:6px;margin:12px 0">${safeOtp}</div>
        <div style="font-size:12px;color:#64748b">Expires in 10 minutes</div>
      </div>
      <p style="line-height:1.7;font-size:13px;color:#64748b">Never share this code with anyone, including someone claiming to be SomeshaKakuma support. ${isPasswordReset ? 'If you did not request a password reset, ignore this email; your password is unchanged.' : 'If you did not request this code, you can safely ignore this email.'}</p>
    </section>
    <footer style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 24px;color:#94a3b8;font-size:11px">Automated security message from SomeshaKakuma.</footer>
  </main>
</body>
</html>`,
    });
  } catch (err) {
    console.error('[OTP_EMAIL_ERROR]', err);
    throw new Error('Could not send authentication email');
  }
}

async function sendSecurityEmail(email, subject, message) {
  assertEmailConfiguration();

  const safeSubject = String(subject || 'SomeshaKakuma security notification').slice(0, 200);
  const safeMessage = String(message || '').slice(0, 5000);
  const htmlMessage = escapeHtml(safeMessage).replace(/\r?\n/g, '<br>');

  try {
    await transporter.sendMail({
      from: `"SomeshaKakuma" <${emailUser}>`,
      ...(supportEmail ? { replyTo: supportEmail } : {}),
      to: email,
      subject: safeSubject,
      text: safeMessage,
      html: `<!doctype html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
  <main style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:28px">
    <div style="font-size:12px;font-weight:800;letter-spacing:.1em;color:#2563eb;margin-bottom:10px">SOMESHAKAKUMA SECURITY</div>
    <h2 style="margin:0 0 14px;font-size:22px">${escapeHtml(safeSubject)}</h2>
    <p style="margin:0;line-height:1.7;color:#475569">${htmlMessage}</p>
    <p style="margin-top:20px;color:#94a3b8;font-size:12px">Automated security notification from SomeshaKakuma.</p>
  </main>
</body>
</html>`,
    });
  } catch (err) {
    console.error('[SECURITY_EMAIL_ERROR]', err);
    throw new Error('Could not send security notification email');
  }
}

module.exports = sendOTPEmail;
module.exports.sendOTPEmail = sendOTPEmail;
module.exports.sendSecurityEmail = sendSecurityEmail;