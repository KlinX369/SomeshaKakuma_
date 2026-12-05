const DEFAULT_TTL_MS = 60 * 1000;
const MAX_ENTRIES = 500;
const entries = new Map();

function validateKey(key) {
  if (typeof key !== 'string' || !key.trim()) {
    throw new TypeError('Cache keys must be non-empty strings.');
  }
}

function removeExpiredEntries(now = Date.now()) {
  for (const [key, entry] of entries) {
    if (entry.expiresAt <= now) entries.delete(key);
  }
}

function get(key) {
  validateKey(key);
  const entry = entries.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    entries.delete(key);
    return undefined;
  }
  return entry.value;
}

function set(key, value, ttlMs = DEFAULT_TTL_MS) {
  validateKey(key);
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
    throw new RangeError('Cache TTL must be a positive finite number of milliseconds.');
  }
  removeExpiredEntries();
  if (!entries.has(key) && entries.size >= MAX_ENTRIES) {
    const oldestKey = entries.keys().next().value;
    if (oldestKey !== undefined) entries.delete(oldestKey);
  }
  entries.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

function del(key) {
  validateKey(key);
  return entries.delete(key);
}

function clear() {
  entries.clear();
}

module.exports = { get, set, del, clear };
