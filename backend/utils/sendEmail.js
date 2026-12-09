'use strict';
const nodemailer = require('nodemailer');

const emailUser = String(process.env.EMAIL_USER || '').trim();
const emailAppPassword = process.env.EMAIL_APP_PASSWORD;
const supportEmail = String(process.env.SUPPORT_EMAIL || '').trim();
const mailjetApiKey = String(process.env.MAILJET_API_KEY || '').trim();
const mailjetApiSecret = String(process.env.MAILJET_API_SECRET || '').trim();
const mailjetSenderEmail = String(process.env.MAILJET_SENDER_EMAIL || emailUser).trim();
const hasMailjetConfiguration = Boolean(mailjetApiKey && mailjetApiSecret && mailjetSenderEmail);
const hasSmtpConfiguration = Boolean(emailUser && emailAppPassword);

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
  if (!hasMailjetConfiguration && !hasSmtpConfiguration) {
    throw new Error('Configure Mailjet or SMTP email credentials.');
  }
}

function getAddress(value) {
  if (typeof value === 'string') return { email: value };
  if (value && typeof value === 'object' && typeof value.address === 'string') {
    return { email: value.address, name: value.name };
  }
  throw new Error('Email recipient is invalid.');
}

function getSenderName(value) {
  if (value && typeof value === 'object') return value.name || 'SomeshaKakuma';
  const match = String(value || '').match(/^"?([^"<]+)"?\s*<[^>]+>$/);
  return match ? match[1].trim() : 'SomeshaKakuma';
}

function toMailjetMessage(message) {
  const recipients = (Array.isArray(message.to) ? message.to : [message.to])
    .map(getAddress)
    .map(({ email, name }) => ({ Email: email, ...(name ? { Name: name } : {}) }));
  const replyTo = message.replyTo
    ? getAddress(message.replyTo)
    : (supportEmail ? { email: supportEmail } : null);

  return {
    From: { Email: mailjetSenderEmail, Name: getSenderName(message.from) },
    To: recipients,
    Subject: String(message.subject || ''),
    ...(message.text ? { TextPart: message.text } : {}),
    ...(message.html ? { HTMLPart: message.html } : {}),
    ...(replyTo ? { ReplyTo: { Email: replyTo.email, ...(replyTo.name ? { Name: replyTo.name } : {}) } } : {}),
    ...(message.attachments?.length ? {
      Attachments: message.attachments.map((attachment) => ({
        ContentType: attachment.contentType || 'application/octet-stream',
        Filename: attachment.filename || 'attachment',
        Base64Content: Buffer.isBuffer(attachment.content)
          ? attachment.content.toString('base64')
          : Buffer.from(String(attachment.content || ''), 'utf8').toString('base64'),
        ...(attachment.cid ? { ContentID: attachment.cid } : {}),
      })),
    } : {}),
  };
}

async function sendWithMailjet(message) {
  const response = await fetch('https://api.mailjet.com/v3.1/send', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${mailjetApiKey}:${mailjetApiSecret}`).toString('base64')}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ Messages: [toMailjetMessage(message)] }),
  });
  if (!response.ok) {
    throw new Error(`Mailjet returned HTTP ${response.status}.`);
  }
  return response.json();
}

async function deliverEmail(message) {
  if (hasMailjetConfiguration) {
    try {
      return await sendWithMailjet(message);
    } catch (mailjetError) {
      if (!hasSmtpConfiguration) throw mailjetError;
      console.warn('[MAILJET_DELIVERY_FALLBACK] Mailjet delivery failed; trying configured SMTP fallback.');
    }
  }
  if (hasSmtpConfiguration) return transporter.sendMail(message);
  throw new Error('No configured email provider is available.');
}

async function sendOTPEmail(email, otp, purpose = 'authentication') {
  assertEmailConfiguration();
  const fromEmail = hasMailjetConfiguration ? mailjetSenderEmail : emailUser;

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
    await deliverEmail({
      from: `"SomeshaKakuma" <${fromEmail}>`,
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
  const fromEmail = hasMailjetConfiguration ? mailjetSenderEmail : emailUser;

  const safeSubject = String(subject || 'SomeshaKakuma security notification').slice(0, 200);
  const safeMessage = String(message || '').slice(0, 5000);
  const htmlMessage = escapeHtml(safeMessage).replace(/\r?\n/g, '<br>');

  try {
    await deliverEmail({
      from: `"SomeshaKakuma" <${fromEmail}>`,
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

async function sendReportEmail(email, report) {
  assertEmailConfiguration();
  const fromEmail = hasMailjetConfiguration ? mailjetSenderEmail : emailUser;
  if (
    !Buffer.isBuffer(report.pdfBuffer)
    || report.pdfBuffer.subarray(0, 5).toString() !== '%PDF-'
    || !report.verificationCode
  ) {
    throw new Error('A verified PDF report attachment is required.');
  }
  const safeHeader = (value, fallback, maxLength) => (
    String(value || fallback).replace(/[\r\n]+/g, ' ').slice(0, maxLength)
  );
  const schoolName = safeHeader(report.schoolName, 'SomeshaKakuma', 160);
  const studentName = safeHeader(report.studentName, 'Student', 120);
  const examTitle = safeHeader(report.examTitle, 'Academic report', 160);
  const scoreRows = (Array.isArray(report.scores) ? report.scores : []).map((score) => (
    `${score.subject}: ${score.marks}/${score.maxMarks} (${score.grade || '—'})`
  ));
  const metrics = report.metrics || {};
  const verificationCode = safeHeader(report.verificationCode, '', 64);
  const attachmentName = `Report-${safeHeader(studentName, 'Student', 80).replace(/[^A-Za-z0-9._-]+/g, '-')}-${verificationCode}.pdf`;
  const text = [
    `${schoolName} — ${examTitle}`,
    `Student: ${studentName}`,
    `Admission number: ${report.admissionNumber || '—'}`,
    `Class: ${report.className || '—'} ${report.streamName || ''}`.trim(),
    `Academic year: ${report.academicYear || '—'} · ${report.term || ''}`,
    '',
    ...scoreRows,
    '',
    `Total: ${metrics.totalMarks || 0}/${metrics.maxMarks || 0}`,
    `Average: ${metrics.percentage || 0}%`,
    `Overall grade: ${metrics.overallGrade || '—'}`,
    `Attendance: ${metrics.attendance?.rate || 0}%`,
    '',
    `Verified PDF attached. Verification code: ${verificationCode}`,
    'This report was sent by the school through SomeshaKakuma.',
  ].join('\n');
  const htmlRows = (Array.isArray(report.scores) ? report.scores : []).map((score) => `
    <tr>
      <td style="padding:8px;border:1px solid #dbe3ee">${escapeHtml(score.subject)}</td>
      <td style="padding:8px;border:1px solid #dbe3ee;text-align:center">${escapeHtml(score.marks)} / ${escapeHtml(score.maxMarks)}</td>
      <td style="padding:8px;border:1px solid #dbe3ee;text-align:center">${escapeHtml(score.grade || '—')}</td>
    </tr>`).join('');
  const subject = safeHeader(`${examTitle} report for ${studentName}`, 'Student report', 200);

  try {
    await deliverEmail({
      from: { name: schoolName, address: fromEmail },
      ...(supportEmail ? { replyTo: supportEmail } : {}),
      to: email,
      subject,
      text,
      attachments: [{
        filename: attachmentName,
        content: report.pdfBuffer,
        contentType: 'application/pdf',
        contentDisposition: 'attachment',
      }],
      html: `<!doctype html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#14213d">
  <main style="max-width:680px;margin:0 auto;background:#fff;border:1px solid #dbe3ee;border-radius:14px;overflow:hidden">
    <header style="padding:22px 26px;background:#10254b;color:#fff">
      <div style="font-size:12px;letter-spacing:.1em;text-transform:uppercase;opacity:.8">${escapeHtml(schoolName)}</div>
      <h1 style="font-size:22px;margin:8px 0 0">${escapeHtml(examTitle)}</h1>
    </header>
    <section style="padding:24px 26px">
      <h2 style="font-size:18px;margin:0 0 6px">${escapeHtml(studentName)}</h2>
      <p style="margin:0 0 18px;color:#64748b">${escapeHtml(report.admissionNumber || '—')} · ${escapeHtml(report.className || '—')} ${escapeHtml(report.streamName || '')}</p>
      <p style="color:#475569">${escapeHtml(report.academicYear || '—')} · ${escapeHtml(report.term || '')}</p>
      <table style="width:100%;border-collapse:collapse;font-size:13px">
        <thead><tr style="background:#edf2f8"><th style="padding:8px;border:1px solid #dbe3ee;text-align:left">Subject</th><th style="padding:8px;border:1px solid #dbe3ee">Marks</th><th style="padding:8px;border:1px solid #dbe3ee">Grade</th></tr></thead>
        <tbody>${htmlRows || '<tr><td colspan="3" style="padding:10px;border:1px solid #dbe3ee">No marks have been recorded.</td></tr>'}</tbody>
      </table>
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:18px;padding:14px;background:#f8fafc;border:1px solid #dbe3ee;border-radius:10px">
        <span><b>Total</b> ${escapeHtml(metrics.totalMarks || 0)} / ${escapeHtml(metrics.maxMarks || 0)}</span>
        <span><b>Average</b> ${escapeHtml(metrics.percentage || 0)}%</span>
        <span><b>Grade</b> ${escapeHtml(metrics.overallGrade || '—')}</span>
        <span><b>Attendance</b> ${escapeHtml(metrics.attendance?.rate || 0)}%</span>
      </div>
      <p style="margin:20px 0 0;padding:14px;background:#f8fafc;border:1px solid #dbe3ee;border-radius:8px;color:#334155;font-size:12px">
        The colored, verified report card is attached as a PDF. Verification code: <b>${escapeHtml(verificationCode)}</b>
      </p>
      <p style="margin:14px 0 0;color:#64748b;font-size:12px">This academic report was sent by the school through SomeshaKakuma.</p>
    </section>
  </main>
</body>
</html>`,
    });
  } catch (error) {
    console.error('[REPORT_EMAIL_ERROR]', error);
    throw new Error('Could not send the student report email.');
  }
}

module.exports = sendOTPEmail;
module.exports.sendOTPEmail = sendOTPEmail;
module.exports.sendSecurityEmail = sendSecurityEmail;
module.exports.sendReportEmail = sendReportEmail;