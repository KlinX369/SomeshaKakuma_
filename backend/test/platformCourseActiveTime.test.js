const assert = require('node:assert/strict');
const test = require('node:test');
const PlatformCourseActiveTime = require('../models/PlatformCourseActiveTime');
const { recordCourseHeartbeat } = require('../services/platformCourseLearningService');

function clone(document) {
  return {
    ...document,
    sessions: document.sessions.map((session) => ({
      ...session,
      heartbeatIds: [...session.heartbeatIds],
      lastHeartbeatAt: session.lastHeartbeatAt ? new Date(session.lastHeartbeatAt) : null,
    })),
  };
}

function matches(document, filter) {
  if (!document) return false;
  for (const [key, value] of Object.entries(filter)) {
    if (key === 'sessions' && value.$not) {
      if (document.sessions.some((session) => session.sessionId === value.$not.$elemMatch.sessionId)) return false;
      continue;
    }
    if (key === 'sessions' && value.$elemMatch) {
      const expected = value.$elemMatch;
      const session = document.sessions.find((item) => item.sessionId === expected.sessionId);
      if (!session) return false;
      if (expected.heartbeatIds?.$ne && session.heartbeatIds.includes(expected.heartbeatIds.$ne)) return false;
      if (Object.hasOwn(expected, 'lastHeartbeatAt')) {
        const actual = session.lastHeartbeatAt && new Date(session.lastHeartbeatAt).getTime();
        const wanted = expected.lastHeartbeatAt && new Date(expected.lastHeartbeatAt).getTime();
        if (actual !== wanted) return false;
      }
      if (expected.activeSeconds?.$lte !== undefined && session.activeSeconds > expected.activeSeconds.$lte) return false;
      continue;
    }
    if (key === 'activeSeconds' && value.$lte !== undefined) {
      if (document.activeSeconds > value.$lte) return false;
      continue;
    }
    if (document[key] !== value) return false;
  }
  return true;
}

function apply(document, update) {
  if (update.$inc) {
    Object.entries(update.$inc).forEach(([path, amount]) => {
      if (path === 'activeSeconds') document.activeSeconds += amount;
      else if (path === 'sessions.$.activeSeconds') document.sessions[0].activeSeconds += amount;
    });
  }
  if (update.$push?.sessions) document.sessions.push(update.$push.sessions);
  if (update.$set) {
    const [path, value] = Object.entries(update.$set)[0];
    if (path === 'sessions.$.lastHeartbeatAt') document.sessions[0].lastHeartbeatAt = value;
  }
  if (update.$addToSet) {
    const id = update.$addToSet['sessions.$.heartbeatIds'];
    const session = document.sessions[0];
    if (!session.heartbeatIds.includes(id)) session.heartbeatIds.push(id);
  }
}

test('POST /api/individual-learning/courses/:courseId/activity/heartbeat accepts {sessionId, heartbeatId, active} idempotently and resets inactive baselines', async (t) => {
  const originals = {
    findOneAndUpdate: PlatformCourseActiveTime.findOneAndUpdate,
    findOne: PlatformCourseActiveTime.findOne,
  };
  let stored;
  PlatformCourseActiveTime.findOneAndUpdate = async (filter, update, options = {}) => {
    if (!stored && options.upsert) {
      stored = {
        courseId: filter.courseId,
        learnerId: filter.learnerId,
        dateKey: filter.dateKey,
        activeSeconds: 0,
        sessions: [],
      };
      return clone(stored);
    }
    if (!matches(stored, filter)) return null;
    if (update.$setOnInsert) return clone(stored);
    apply(stored, update);
    return clone(stored);
  };
  PlatformCourseActiveTime.findOne = () => ({ lean: async () => stored && clone(stored) });
  t.after(() => {
    PlatformCourseActiveTime.findOneAndUpdate = originals.findOneAndUpdate;
    PlatformCourseActiveTime.findOne = originals.findOne;
  });

  const base = new Date('2026-12-11T12:00:00.000Z');
  const identity = {
    courseId: 'course-id',
    learnerId: 'learner-id',
    sessionId: 'tab-session',
  };
  const start = await recordCourseHeartbeat({
    ...identity, heartbeatId: 'heartbeat-1', active: true, now: base,
  });
  assert.deepEqual(start, { accepted: true, activeSeconds: 0 });

  const minute = await recordCourseHeartbeat({
    ...identity, heartbeatId: 'heartbeat-2', active: true, now: new Date(base.getTime() + 60000),
  });
  assert.deepEqual(minute, { accepted: true, activeSeconds: 60 });
  const duplicate = await recordCourseHeartbeat({
    ...identity, heartbeatId: 'heartbeat-2', active: true, now: new Date(base.getTime() + 120000),
  });
  assert.deepEqual(duplicate, { accepted: false, activeSeconds: 60 });

  const hidden = await recordCourseHeartbeat({
    ...identity, heartbeatId: 'heartbeat-3', active: false, now: new Date(base.getTime() + 120000),
  });
  assert.deepEqual(hidden, { accepted: true, activeSeconds: 60 });
  const resumed = await recordCourseHeartbeat({
    ...identity, heartbeatId: 'heartbeat-4', active: true, now: new Date(base.getTime() + 10 * 60000),
  });
  assert.deepEqual(resumed, { accepted: true, activeSeconds: 60 });
  const nextMinute = await recordCourseHeartbeat({
    ...identity, heartbeatId: 'heartbeat-5', active: true, now: new Date(base.getTime() + 11 * 60000),
  });
  assert.deepEqual(nextMinute, { accepted: true, activeSeconds: 120 });
});

test('active heartbeat does not exceed the daily cap and rejects rapid requests', async (t) => {
  const originals = {
    findOneAndUpdate: PlatformCourseActiveTime.findOneAndUpdate,
    findOne: PlatformCourseActiveTime.findOne,
  };
  const now = new Date('2026-12-11T12:00:00.000Z');
  let stored = {
    courseId: 'course-id',
    learnerId: 'learner-id',
    dateKey: '2026-12-11',
    activeSeconds: 28800,
    sessions: [{
      sessionId: 'tab-session',
      activeSeconds: 28800,
      heartbeatIds: [],
      lastHeartbeatAt: new Date(now.getTime() - 60000),
    }],
  };
  PlatformCourseActiveTime.findOneAndUpdate = async (filter, update, options = {}) => {
    if (options.upsert) return clone(stored);
    if (!matches(stored, filter)) return null;
    apply(stored, update);
    return clone(stored);
  };
  PlatformCourseActiveTime.findOne = () => ({ lean: async () => clone(stored) });
  t.after(() => {
    PlatformCourseActiveTime.findOneAndUpdate = originals.findOneAndUpdate;
    PlatformCourseActiveTime.findOne = originals.findOne;
  });

  const capped = await recordCourseHeartbeat({
    courseId: 'course-id',
    learnerId: 'learner-id',
    sessionId: 'tab-session',
    heartbeatId: 'new-heartbeat',
    active: true,
    now,
  });
  assert.deepEqual(capped, { accepted: false, activeSeconds: 28800 });
});
