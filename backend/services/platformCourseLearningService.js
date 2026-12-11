const mongoose = require('mongoose');
const PlatformCourseActivity = require('../models/PlatformCourseActivity');
const PlatformCourseActiveTime = require('../models/PlatformCourseActiveTime');
const PlatformCourseEnrollment = require('../models/PlatformCourseEnrollment');
const Staff = require('../models/Schema');

const DEFAULT_CHAPTER_TITLE = 'Course introduction';
const HEARTBEAT_MAX_INTERVAL_SECONDS = 60;
const HEARTBEAT_MIN_INTERVAL_MS = 10 * 1000;
const MAX_ACTIVE_SECONDS_PER_DAY = 8 * 60 * 60;
const MAX_HEARTBEATS_PER_SESSION = 600;
const MAX_SESSIONS_PER_DAY = 20;

function dateKeyInNairobi(value = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

function addDays(dateKey, days) {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function mondayFor(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return addDays(dateKey, -((weekday + 6) % 7));
}

function getChapter(item) {
  const title = String(item.chapterTitle || DEFAULT_CHAPTER_TITLE).trim() || DEFAULT_CHAPTER_TITLE;
  const orderIndex = Math.max(0, Number(item.chapterOrderIndex) || 0);
  return { title, orderIndex, key: `${orderIndex}:${title.toLowerCase()}` };
}

function getCourseUnits(progress) {
  const completedLessons = new Set((progress.enrollment.completedLessonIds || []).map(String));
  const unitsByKey = new Map();
  const addItem = (item, type) => {
    const chapter = getChapter(item);
    if (!unitsByKey.has(chapter.key)) {
      unitsByKey.set(chapter.key, {
        id: chapter.key,
        title: chapter.title,
        orderIndex: chapter.orderIndex,
        lessons: [],
        assignments: [],
      });
    }
    unitsByKey.get(chapter.key)[type].push(item);
  };
  progress.lessons.forEach((lesson) => addItem(lesson, 'lessons'));
  progress.assignments.forEach((assignment) => addItem(assignment, 'assignments'));

  const units = [...unitsByKey.values()].sort((left, right) => (
    left.orderIndex - right.orderIndex || left.title.localeCompare(right.title)
  ));
  let previousUnitsComplete = true;
  return units.map((unit) => {
    const lessonDone = unit.lessons.filter((lesson) => completedLessons.has(String(lesson._id))).length;
    const requiredAssignments = unit.assignments.filter((assignment) => assignment.isRequired);
    const passedAssignments = requiredAssignments.filter((assignment) => {
      const submission = progress.submissionsByAssignment.get(String(assignment._id));
      return submission?.status === 'graded' && Number(submission.score) >= assignment.passMark;
    }).length;
    const requirements = unit.lessons.length + requiredAssignments.length;
    const completedRequirements = lessonDone + passedAssignments;
    const completed = completedRequirements === requirements;
    const result = {
      ...unit,
      locked: !previousUnitsComplete,
      completed,
      progressPercent: requirements ? Math.round((completedRequirements / requirements) * 100) : 100,
    };
    previousUnitsComplete = previousUnitsComplete && completed;
    return result;
  });
}

async function upsertActivity({ courseId, learnerId, eventType, eventKey, dateKey, xpEarned = 0 }) {
  try {
    return await PlatformCourseActivity.findOneAndUpdate(
      { courseId, learnerId, eventKey },
      { $setOnInsert: { courseId, learnerId, eventType, eventKey, dateKey, xpEarned } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );
  } catch (error) {
    if (error.code === 11000) return null;
    throw error;
  }
}

async function recordCourseVisit(courseId, learnerId, now = new Date()) {
  const dateKey = dateKeyInNairobi(now);
  await upsertActivity({
    courseId,
    learnerId,
    eventType: 'visit',
    eventKey: `visit:${dateKey}`,
    dateKey,
  });
}

async function recordCourseHeartbeat({
  courseId,
  learnerId,
  sessionId,
  heartbeatId,
  active,
  now = new Date(),
}) {
  const validIdentifier = (value) => (
    typeof value === 'string'
    && value.length >= 1
    && value.length <= 80
    && /^[A-Za-z0-9._:-]+$/.test(value)
  );
  if (!validIdentifier(sessionId) || !validIdentifier(heartbeatId)) {
    const error = new Error('Provide valid sessionId and heartbeatId values.');
    error.statusCode = 400;
    throw error;
  }

  const dateKey = dateKeyInNairobi(now);
  const filter = { courseId, learnerId, dateKey };
  await PlatformCourseActiveTime.findOneAndUpdate(
    filter,
    { $setOnInsert: { ...filter, activeSeconds: 0, sessions: [] } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );

  const findCurrent = async () => {
    const current = await PlatformCourseActiveTime.findOne(filter).lean();
    return {
      document: current,
      session: current?.sessions?.find((item) => item.sessionId === sessionId),
    };
  };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { document, session } = await findCurrent();
    if (session?.heartbeatIds.includes(heartbeatId)) {
      return { accepted: false, activeSeconds: session.activeSeconds || 0 };
    }
    if (session && session.heartbeatIds.length >= MAX_HEARTBEATS_PER_SESSION) {
      return { accepted: false, activeSeconds: session.activeSeconds || 0 };
    }

    if (active !== true) {
      if (!session) {
        if (document.sessions.length >= MAX_SESSIONS_PER_DAY) {
          return { accepted: false, activeSeconds: 0 };
        }
        const closedSession = await PlatformCourseActiveTime.findOneAndUpdate(
          {
            ...filter,
            sessions: { $not: { $elemMatch: { sessionId } } },
          },
          {
            $push: {
              sessions: {
                sessionId,
                activeSeconds: 0,
                lastHeartbeatAt: null,
                heartbeatIds: [heartbeatId],
              },
            },
          },
          { returnDocument: 'after' }
        );
        if (closedSession) return { accepted: true, activeSeconds: 0 };
        continue;
      }
      const updated = await PlatformCourseActiveTime.findOneAndUpdate(
        {
          ...filter,
          sessions: {
            $elemMatch: {
              sessionId,
              lastHeartbeatAt: session.lastHeartbeatAt,
              heartbeatIds: { $ne: heartbeatId },
            },
          },
        },
        {
          $set: { 'sessions.$.lastHeartbeatAt': null },
          $addToSet: { 'sessions.$.heartbeatIds': heartbeatId },
        },
        { returnDocument: 'after' }
      );
      if (updated) return { accepted: true, activeSeconds: session.activeSeconds || 0 };
      continue;
    }

    if (!session) {
      if (document.sessions.length >= MAX_SESSIONS_PER_DAY) {
        return { accepted: false, activeSeconds: 0 };
      }
      const createdSession = await PlatformCourseActiveTime.findOneAndUpdate(
        {
          ...filter,
          sessions: { $not: { $elemMatch: { sessionId } } },
        },
        {
          $push: {
            sessions: {
              sessionId,
              activeSeconds: 0,
              lastHeartbeatAt: now,
              heartbeatIds: [heartbeatId],
            },
          },
        },
        { returnDocument: 'after' }
      );
      if (createdSession) return { accepted: true, activeSeconds: 0 };
      continue;
    }

    const previousAt = session.lastHeartbeatAt ? new Date(session.lastHeartbeatAt) : null;
    if (!previousAt) {
      const started = await PlatformCourseActiveTime.findOneAndUpdate(
        {
          ...filter,
          sessions: {
            $elemMatch: {
              sessionId,
              lastHeartbeatAt: null,
              heartbeatIds: { $ne: heartbeatId },
            },
          },
        },
        {
          $set: { 'sessions.$.lastHeartbeatAt': now },
          $addToSet: { 'sessions.$.heartbeatIds': heartbeatId },
        },
        { returnDocument: 'after' }
      );
      if (started) return { accepted: true, activeSeconds: session.activeSeconds || 0 };
      continue;
    }
    const elapsedSeconds = previousAt
      ? Math.floor((now.getTime() - previousAt.getTime()) / 1000)
      : 0;
    const shouldCredit = elapsedSeconds >= HEARTBEAT_MIN_INTERVAL_MS / 1000;
    const creditSeconds = shouldCredit
      ? Math.min(elapsedSeconds, HEARTBEAT_MAX_INTERVAL_SECONDS)
      : 0;
    const query = {
      ...filter,
      sessions: {
        $elemMatch: {
          sessionId,
          lastHeartbeatAt: previousAt,
          heartbeatIds: { $ne: heartbeatId },
          ...(shouldCredit
            ? { activeSeconds: { $lte: MAX_ACTIVE_SECONDS_PER_DAY - creditSeconds } }
            : {}),
        },
      },
      ...(creditSeconds
        ? { activeSeconds: { $lte: MAX_ACTIVE_SECONDS_PER_DAY - creditSeconds } }
        : {}),
    };
    const changes = { $addToSet: { 'sessions.$.heartbeatIds': heartbeatId } };
    if (creditSeconds) {
      changes.$inc = {
        activeSeconds: creditSeconds,
        'sessions.$.activeSeconds': creditSeconds,
      };
      changes.$set = { 'sessions.$.lastHeartbeatAt': now };
    }
    const updated = await PlatformCourseActiveTime.findOneAndUpdate(query, changes, { returnDocument: 'after' });
    if (updated) {
      const updatedSession = updated.sessions.find((item) => item.sessionId === sessionId);
      return { accepted: Boolean(creditSeconds), activeSeconds: updatedSession.activeSeconds };
    }
  }
  const { session } = await findCurrent();
  return { accepted: false, activeSeconds: session?.activeSeconds || 0 };
}

async function awardLessonXp(courseId, learnerId, lessonId, now = new Date()) {
  const dateKey = dateKeyInNairobi(now);
  const activity = await upsertActivity({
    courseId,
    learnerId,
    eventType: 'lesson_completed',
    eventKey: `lesson:${lessonId}`,
    dateKey,
    xpEarned: 10,
  });
  return Boolean(activity);
}

async function awardAssignmentXp(courseId, learnerId, assignment, submission, now = new Date()) {
  const score = Math.max(0, Number(submission.score) || 0);
  const passed = score >= assignment.passMark;
  const xpEarned = Math.round((score / assignment.maxScore) * 20) + (passed ? 10 : 0);
  const dateKey = dateKeyInNairobi(submission.submittedAt || now);
  await PlatformCourseActivity.findOneAndUpdate(
    {
      courseId,
      learnerId,
      eventKey: `assignment:${submission._id}:${new Date(submission.submittedAt || now).getTime()}`,
    },
    {
      $set: { eventType: 'assignment_graded', dateKey, xpEarned },
      $setOnInsert: { courseId, learnerId },
    },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );
}

function consecutiveStreak(qualifiedDays) {
  const qualified = new Set(qualifiedDays);
  const sorted = [...qualified].sort();
  let longest = 0;
  let current = 0;
  let previous = '';
  sorted.forEach((day) => {
    current = previous && addDays(previous, 1) === day ? current + 1 : 1;
    longest = Math.max(longest, current);
    previous = day;
  });
  const today = dateKeyInNairobi();
  const startDay = qualified.has(today) ? today : addDays(today, -1);
  let streakDays = 0;
  let cursor = startDay;
  while (qualified.has(cursor)) {
    streakDays += 1;
    cursor = addDays(cursor, -1);
  }
  return { streakDays, longestStreak: longest, todayCompleted: qualified.has(today) };
}

async function getCourseLeaderboard(courseId, learnerId) {
  const today = dateKeyInNairobi();
  const currentWeekStart = mondayFor(today);
  const nextWeekStart = addDays(currentWeekStart, 7);
  const previousWeekStart = addDays(currentWeekStart, -7);
  const [earnedTotals, previousWeek, learnerActivity, enrollments] = await Promise.all([
    PlatformCourseActivity.aggregate([
      { $match: { courseId, xpEarned: { $gt: 0 } } },
      { $group: { _id: '$learnerId', xp: { $sum: '$xpEarned' } } },
      { $sort: { xp: -1, _id: 1 } },
    ]),
    PlatformCourseActivity.aggregate([
      { $match: { courseId, dateKey: { $gte: previousWeekStart, $lt: currentWeekStart }, xpEarned: { $gt: 0 } } },
      { $group: { _id: '$learnerId', xp: { $sum: '$xpEarned' } } },
      { $sort: { xp: -1, _id: 1 } },
      { $limit: 1 },
    ]),
    PlatformCourseActivity.find({ courseId, learnerId }).select('dateKey eventType').lean(),
    PlatformCourseEnrollment.find({ courseId }).select('learnerId').lean(),
  ]);
  const thisWeekByLearner = await PlatformCourseActivity.aggregate([
    { $match: { courseId, dateKey: { $gte: currentWeekStart, $lt: nextWeekStart }, xpEarned: { $gt: 0 } } },
    { $group: { _id: '$learnerId', xp: { $sum: '$xpEarned' } } },
  ]);
  const weeklyXpByLearner = new Map(thisWeekByLearner.map((item) => [String(item._id), item.xp]));
  const xpByLearner = new Map(earnedTotals.map((item) => [String(item._id), item.xp]));
  const totals = enrollments.map((enrollment) => {
    const id = String(enrollment.learnerId);
    return { _id: enrollment.learnerId, xp: xpByLearner.get(id) || 0 };
  }).sort((left, right) => right.xp - left.xp || String(left._id).localeCompare(String(right._id)));
  const current = totals.find((item) => String(item._id) === String(learnerId));
  const currentRank = totals.findIndex((item) => String(item._id) === String(learnerId)) + 1;
  const topRows = totals.slice(0, 20);
  const userIds = new Set([
    ...topRows.map((item) => String(item._id)),
    ...(current ? [String(current._id)] : []),
    ...(previousWeek[0] ? [String(previousWeek[0]._id)] : []),
  ]);
  const users = await Staff.find({ _id: mongoose.trusted({ $in: [...userIds] }) }).select('name').lean();
  const namesById = new Map(users.map((user) => [String(user._id), user.name || 'Learner']));
  const leaderboard = topRows.map((item, index) => ({
    learnerId: String(item._id),
    name: namesById.get(String(item._id)) || 'Learner',
    rank: index + 1,
    xp: item.xp,
    weeklyXp: weeklyXpByLearner.get(String(item._id)) || 0,
    isCurrentLearner: String(item._id) === String(learnerId),
  }));
  if (current && !leaderboard.some((item) => item.isCurrentLearner)) {
    leaderboard.push({
      learnerId: String(current._id),
      name: namesById.get(String(current._id)) || 'Learner',
      rank: currentRank,
      xp: current.xp,
      weeklyXp: weeklyXpByLearner.get(String(current._id)) || 0,
      isCurrentLearner: true,
    });
  } else if (!current) {
    leaderboard.push({
      learnerId: String(learnerId),
      name: namesById.get(String(learnerId)) || 'You',
      rank: currentRank,
      xp: 0,
      weeklyXp: 0,
      isCurrentLearner: true,
    });
  }
  const dayGroups = new Map();
  learnerActivity.forEach((event) => {
    if (!dayGroups.has(event.dateKey)) dayGroups.set(event.dateKey, new Set());
    dayGroups.get(event.dateKey).add(event.eventType);
  });
  const qualifiedDays = [...dayGroups.entries()]
    .filter(([, types]) => types.has('visit') && types.has('lesson_completed'))
    .map(([dateKey]) => dateKey);
  const streak = consecutiveStreak(qualifiedDays);
  const previousWinner = previousWeek[0] && {
    name: namesById.get(String(previousWeek[0]._id)) || 'Learner',
    xp: previousWeek[0].xp,
    weekStart: previousWeekStart,
    weekEnd: addDays(currentWeekStart, -1),
  };
  return {
    leaderboard,
    learner: {
      rank: currentRank,
      xp: current?.xp || 0,
      weeklyXp: weeklyXpByLearner.get(String(learnerId)) || 0,
      ...streak,
    },
    previousWeekWinner: previousWinner || null,
    weekStart: currentWeekStart,
    refreshIntervalSeconds: 20,
  };
}

module.exports = {
  DEFAULT_CHAPTER_TITLE,
  getChapter,
  getCourseUnits,
  dateKeyInNairobi,
  recordCourseHeartbeat,
  recordCourseVisit,
  awardLessonXp,
  awardAssignmentXp,
  getCourseLeaderboard,
};
