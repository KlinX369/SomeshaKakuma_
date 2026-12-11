const mongoose = require('mongoose');
const crypto = require('crypto');
const EmailOutbox = require('../models/EmailOutbox');
const { sendOTPEmail, sendSecurityEmail, sendReportEmail } = require('../utils/sendEmail');
const { withMongoRetry } = require('../utils/mongoRetry');

const RETRY_DELAYS_MS = [30 * 1000, 2 * 60 * 1000, 10 * 60 * 1000];
const OTP_TTL_MS = 10 * 60 * 1000;
const OUTBOX_BATCH_SIZE = 10;
const OUTBOX_CONCURRENCY = 3;
const STALE_DELIVERY_MS = 2 * 60 * 1000;
let workerTimer = null;
let workerRunning = false;

function getOtpEncryptionKey() {
  const secret = String(process.env.EMAIL_OUTBOX_ENCRYPTION_KEY || process.env.JWT_SECRET || '');
  if (!secret) throw new Error('JWT_SECRET or EMAIL_OUTBOX_ENCRYPTION_KEY is required for OTP email queuing.');
  return crypto.createHmac('sha256', secret).update('somesha-email-outbox-otp-v1').digest();
}

function encryptOtpPayload(payload) {
  if (typeof payload?.otp !== 'string' || !payload.otp) {
    throw new Error('Authentication emails require an OTP.');
  }
  const { otp, ...otherPayload } = payload;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getOtpEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(otp, 'utf8'), cipher.final()]);
  return {
    ...otherPayload,
    otpEncryptionVersion: 1,
    otpIv: iv.toString('base64'),
    otpAuthTag: cipher.getAuthTag().toString('base64'),
    otpCiphertext: ciphertext.toString('base64'),
  };
}

function decryptOtpPayload(payload) {
  if (typeof payload?.otpCiphertext !== 'string') {
    if (typeof payload?.otp === 'string' && payload.otp) return payload.otp;
    throw new Error('Queued authentication email has no OTP payload.');
  }
  if (payload.otpEncryptionVersion !== 1) {
    throw new Error('Queued authentication email uses an unsupported encryption version.');
  }
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getOtpEncryptionKey(),
    Buffer.from(payload.otpIv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(payload.otpAuthTag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(payload.otpCiphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

async function enqueueEmail({
  recipient,
  template,
  subject = '',
  message = '',
  payload = {},
  expiresAt = null,
}) {
  if (process.env.NODE_ENV === 'test') return null;
  const securedPayload = ['authentication', 'password-reset'].includes(template)
    ? encryptOtpPayload(payload)
    : payload;
  const item = await EmailOutbox.create({
    recipient,
    template,
    subject,
    message,
    payload: securedPayload,
    status: 'pending',
    attempts: 0,
    nextAttemptAt: new Date(),
    expiresAt,
  });
  if (workerTimer) setImmediate(() => { void processEmailOutbox(); });
  return item;
}

async function deliverItem(item) {
  if (item.template === 'authentication' || item.template === 'password-reset') {
    await sendOTPEmail(
      item.recipient,
      decryptOtpPayload(item.payload),
      item.template === 'password-reset' ? 'password-reset' : 'authentication'
    );
    return;
  }
  if (item.template === 'security') {
    await sendSecurityEmail(item.recipient, item.subject, item.message);
    return;
  }
  if (item.template === 'report') {
    await sendReportEmail(item.recipient, item.payload?.report);
  }
}

async function processEmailOutbox() {
  if (workerRunning) return;
  if (process.env.NODE_ENV !== 'test' && mongoose.connection.readyState !== 1) return;
  workerRunning = true;
  try {
    const now = new Date();
    const staleCutoff = new Date(now.getTime() - STALE_DELIVERY_MS);
    await withMongoRetry(() => EmailOutbox.updateMany(
      {
        status: 'sending',
        lastAttemptAt: mongoose.trusted({ $lte: staleCutoff }),
      },
      {
        $set: {
          status: 'failed',
          nextAttemptAt: now,
          lastError: 'Previous delivery attempt was interrupted.',
        },
      }
    ));
    const items = await withMongoRetry(() => EmailOutbox.find({
      status: mongoose.trusted({ $in: ['pending', 'failed'] }),
      nextAttemptAt: mongoose.trusted({ $lte: now }),
    }).sort({ template: 1, nextAttemptAt: 1 }).limit(OUTBOX_BATCH_SIZE).lean());

    for (let offset = 0; offset < items.length; offset += OUTBOX_CONCURRENCY) {
      const batch = items.slice(offset, offset + OUTBOX_CONCURRENCY);
      await Promise.all(batch.map(async (item) => {
        const otpExpiresAt = item.expiresAt || (
          item.createdAt ? new Date(new Date(item.createdAt).getTime() + OTP_TTL_MS) : null
        );
        if (
          ['authentication', 'password-reset'].includes(item.template)
          && otpExpiresAt
          && new Date(otpExpiresAt).getTime() <= now.getTime()
        ) {
          await withMongoRetry(() => EmailOutbox.updateOne(
            { _id: item._id, status: mongoose.trusted({ $in: ['pending', 'failed'] }) },
            { $set: { status: 'expired', payload: {}, lastError: 'OTP expired before delivery.' } }
          ));
          return;
        }
        const claimed = await withMongoRetry(() => EmailOutbox.findOneAndUpdate(
          { _id: item._id, status: mongoose.trusted({ $in: ['pending', 'failed'] }) },
          { $set: { status: 'sending', lastAttemptAt: new Date() }, $inc: { attempts: 1 } },
          { returnDocument: 'after' }
        ));
        if (!claimed) return;

        try {
          await deliverItem(claimed);
          await withMongoRetry(() => EmailOutbox.updateOne(
            { _id: claimed._id, status: 'sending' },
            {
              $set: {
                status: 'sent',
                sentAt: new Date(),
                lastError: '',
                ...( ['authentication', 'password-reset'].includes(claimed.template)
                  ? { payload: {} }
                  : {}),
              },
            }
          ));
        } catch (error) {
          const retryIndex = Math.min(Math.max(claimed.attempts - 1, 0), RETRY_DELAYS_MS.length - 1);
          await withMongoRetry(() => EmailOutbox.updateOne(
            { _id: claimed._id, status: 'sending' },
            {
              $set: {
                status: 'failed',
                nextAttemptAt: new Date(Date.now() + RETRY_DELAYS_MS[retryIndex]),
                lastError: String(error.message || 'Email delivery failed').slice(0, 500),
              },
            }
          ));
          console.error('[EMAIL_OUTBOX_ERROR]', error.message);
        }
      }));
    }
  } catch (error) {
    console.error('[EMAIL_OUTBOX_WORKER_ERROR]', error.message);
  } finally {
    workerRunning = false;
  }
}

function startEmailOutboxWorker() {
  if (workerTimer) return;
  void processEmailOutbox();
  workerTimer = setInterval(processEmailOutbox, 30 * 1000);
  workerTimer.unref?.();
}

module.exports = {
  enqueueEmail,
  processEmailOutbox,
  startEmailOutboxWorker,
  encryptOtpPayload,
  decryptOtpPayload,
};
