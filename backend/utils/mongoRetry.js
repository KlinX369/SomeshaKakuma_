const TRANSIENT_CODES = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'EPIPE',
]);
const RETRY_DELAYS_MS = [250, 750];

function isTransientMongoError(error) {
  const pending = [error];
  const seen = new Set();
  while (pending.length) {
    const current = pending.pop();
    if (!current || typeof current !== 'object' || seen.has(current)) continue;
    seen.add(current);
    if (
      TRANSIENT_CODES.has(current.code)
      || /Mongo(Network|ServerSelection|PoolCleared)/.test(current.name || '')
      || ['RetryableReadError', 'RetryableWriteError'].some((label) => (
        typeof current.hasErrorLabel === 'function' && current.hasErrorLabel(label)
      ))
    ) return true;
    pending.push(current.cause, current.reason);
  }
  return false;
}

async function withMongoRetry(operation, retries = RETRY_DELAYS_MS.length) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= retries || !isTransientMongoError(error)) throw error;
      const delay = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

module.exports = { isTransientMongoError, withMongoRetry };
