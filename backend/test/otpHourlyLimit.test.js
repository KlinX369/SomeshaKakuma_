const assert = require('node:assert/strict');
const test = require('node:test');
const Schema = require('../models/Schema');
const authController = require('../controllers/authController');
const assertSafeMongooseFilter = require('../test-support/assertSafeMongooseFilter');

test('OTP issuance is capped at five per account in a rolling hour', async (t) => {
  const originalUpdateOne = Schema.updateOne;
  const originalFindById = Schema.findById;
  let windowStartedAt = null;
  let count = 0;

  Schema.updateOne = async (filter, update) => {
    const safeFilter = assertSafeMongooseFilter(filter);
    const resetCondition = safeFilter.$or?.find((condition) => condition.otpHourlyWindowStartedAt?.$lte);
    if (resetCondition) {
      const cutoff = resetCondition.otpHourlyWindowStartedAt.$lte;
      if (!windowStartedAt || windowStartedAt <= cutoff) {
        windowStartedAt = update.$set.otpHourlyWindowStartedAt;
        count = update.$set.otpHourlyCount;
        return { matchedCount: 1 };
      }
      return { matchedCount: 0 };
    }

    if (windowStartedAt && count < 5 && windowStartedAt > safeFilter.otpHourlyWindowStartedAt.$gt) {
      count += update.$inc.otpHourlyCount;
      return { matchedCount: 1 };
    }
    return { matchedCount: 0 };
  };
  Schema.findById = () => ({
    select() { return this; },
    lean: async () => ({ otpHourlyCount: count, otpHourlyWindowStartedAt: windowStartedAt }),
  });
  t.after(() => {
    Schema.updateOne = originalUpdateOne;
    Schema.findById = originalFindById;
  });

  const start = new Date('2026-12-08T10:00:00.000Z');
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = await authController.reserveOtpHourlySlot('staff-id', new Date(start.getTime() + attempt * 60_000));
    assert.equal(result.allowed, true);
  }

  const blocked = await authController.reserveOtpHourlySlot('staff-id', new Date(start.getTime() + 5 * 60_000));
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.resetAt.toISOString(), '2026-12-08T11:00:00.000Z');

  const afterWindow = await authController.reserveOtpHourlySlot('staff-id', new Date(start.getTime() + 60 * 60_000));
  assert.equal(afterWindow.allowed, true);
  assert.equal(count, 1);
});
