const axios = require('axios');

const AT_USERNAME = process.env.AT_USERNAME;
const AT_API_KEY  = process.env.AT_API_KEY;
const AT_SENDER_ID = process.env.AT_SENDER_ID || '';

/* Normalize Kenyan/international numbers to +254... or +country...
   Accepts: 0712345678, 254712345678, +254712345678, +211... etc. */
function normalizePhone(raw) {
  if (!raw) return null;
  const s = String(raw).replace(/[^\d+]/g, '');
  if (!s) return null;
  if (s.startsWith('+')) return s;
  if (s.startsWith('0') && s.length === 10) return '+254' + s.slice(1);   // 0712... → +254712...
  if (s.startsWith('254') && s.length === 12) return '+' + s;             // 254712... → +254712...
  if (s.length === 9 && s.startsWith('7')) return '+254' + s;             // 712345678 → +254712345678
  return s.startsWith('+') ? s : '+' + s;
}

/**
 * Sends an SMS. Returns { ok, mocked?, error? }.
 * Never throws — caller should log warnings and continue.
 */
exports.sendSMS = async (to, message) => {
  const phone = normalizePhone(to);
  if (!phone) {
    console.warn('[SMS] Invalid phone number:', to);
    return { ok: false, error: 'invalid-phone' };
  }

  // No credentials configured → mock (dev mode)
  if (!AT_USERNAME || !AT_API_KEY) {
    console.log(`[SMS-MOCK] → ${phone}\n         ${message.slice(0, 120)}${message.length > 120 ? '…' : ''}`);
    return { ok: true, mocked: true };
  }

  try {
    const body = new URLSearchParams();
    body.append('username', AT_USERNAME);
    body.append('to', phone);
    body.append('message', message);
    if (AT_SENDER_ID) body.append('from', AT_SENDER_ID);

    const res = await axios.post(
      'https://api.africastalking.com/version1/messaging',
      body.toString(),
      {
        headers: {
          apiKey: AT_API_KEY,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        timeout: 10000,
      }
    );

    const recipients = res.data?.SMSMessageData?.Recipients || [];
    const success = recipients.some((r) => r.status === 'Success');
    if (!success) {
      console.warn('[SMS] Non-success response:', recipients);
      return { ok: false, error: 'at-non-success', data: recipients };
    }
    return { ok: true };
  } catch (err) {
    console.error('[SMS ERROR]', err.message);
    return { ok: false, error: err.message };
  }
};