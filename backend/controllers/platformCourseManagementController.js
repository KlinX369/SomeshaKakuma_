const mongoose = require('mongoose');
const PlatformCourse = require('../models/PlatformCourse');
const PlatformCourseEnrollment = require('../models/PlatformCourseEnrollment');
const PlatformCourseActiveTime = require('../models/PlatformCourseActiveTime');
const PlatformCourseActivity = require('../models/PlatformCourseActivity');
const PlatformCourseGradeEvent = require('../models/PlatformCourseGradeEvent');
const PlatformCourseAssignment = require('../models/PlatformCourseAssignment');
const PlatformCourseAssignmentSubmission = require('../models/PlatformCourseAssignmentSubmission');
const PlatformCourseLesson = require('../models/PlatformCourseLesson');
const Staff = require('../models/Schema');
const {
  createOption,
  listOptions,
  setOptionActive,
} = require('../services/platformCourseTaxonomyService');
const { dateKeyInNairobi } = require('../services/platformCourseLearningService');

function respondError(res, error, fallback, tag) {
  const status = error?.statusCode || 500;
  if (status >= 500) console.error(tag, error);
  return res.status(status).json({
    message: error?.statusCode ? error.message : fallback,
  });
}

function parsePositiveInteger(value, fallback, maximum, label) {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum) {
    const error = new Error(`${label} must be a whole number from 1 to ${maximum}.`);
    error.statusCode = 400;
    throw error;
  }
  return parsed;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseDateRange(query) {
  if (query.period === 'all') {
    return {
      from: null,
      to: dateKeyInNairobi(),
      dates: [],
      bucket: 'month',
    };
  }
  const { from, to } = query;
  const validDate = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  if (!validDate(from) || !validDate(to) || from > to) {
    const error = new Error('Provide valid from and to dates in YYYY-MM-DD format.');
    error.statusCode = 400;
    throw error;
  }
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
  if (days > 366) {
    const error = new Error('The date range cannot exceed 366 days.');
    error.statusCode = 400;
    throw error;
  }
  const dates = [];
  let date = from;
  for (let index = 0; index < days; index += 1) {
    dates.push(date);
    date = dateKeyInNairobi(new Date(Date.parse(`${date}T00:00:00Z`) + 86400000));
  }
  return { from, to, dates, bucket: 'day' };
}

function rangeMatch(range) {
  return {
    ...(range.from ? { $gte: range.from } : {}),
    ...(range.to ? { $lte: range.to } : {}),
  };
}

function rangeDates(range, startDate) {
  if (range.bucket === 'day') return range.dates;
  const start = startDate ? dateKeyInNairobi(new Date(startDate)).slice(0, 7) : range.to.slice(0, 7);
  const end = range.to.slice(0, 7);
  const dates = [];
  let [year, month] = start.split('-').map(Number);
  const [endYear, endMonth] = end.split('-').map(Number);
  while (year < endYear || (year === endYear && month <= endMonth)) {
    dates.push(`${year}-${String(month).padStart(2, '0')}`);
    month += 1;
    if (month > 12) {
      year += 1;
      month = 1;
    }
  }
  return dates;
}

function rangeDateExpression(range, field = '$dateKey') {
  return range.bucket === 'month' ? { $substrBytes: [field, 0, 7] } : field;
}

function parsePage(query, prefix, defaultLimit = 100) {
  const page = parsePositiveInteger(query[`${prefix}Page`], 1, 100000, `${prefix} page`);
  const limit = parsePositiveInteger(query[`${prefix}Limit`], defaultLimit, 200, `${prefix} page size`);
  return { page, limit, skip: (page - 1) * limit };
}

function zeroAverage(value) {
  return Number.isFinite(value) ? Math.round(value * 10) / 10 : null;
}

exports.getCourseManagementOverview = async (_req, res) => {
  try {
    const [courses, aggregates] = await Promise.all([
      PlatformCourse.find()
        .select('title category level status thumbnailUrl createdAt publishedAt')
        .sort({ updatedAt: -1 })
        .lean(),
      PlatformCourseEnrollment.aggregate([
        {
          $lookup: {
            from: Staff.collection.name,
            localField: 'learnerId',
            foreignField: '_id',
            as: 'learner',
          },
        },
        { $unwind: '$learner' },
        { $match: { 'learner.role': 'individual' } },
        {
          $facet: {
            courses: [
              {
                $group: {
                  _id: '$courseId',
                  enrollmentCount: { $sum: 1 },
                  completedCount: {
                    $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
                  },
                },
              },
            ],
            totals: [
              {
                $group: {
                  _id: null,
                  enrollmentCount: { $sum: 1 },
                  completedCount: {
                    $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
                  },
                },
              },
            ],
            learners: [
              { $group: { _id: '$learnerId' } },
              { $count: 'learnerCount' },
            ],
          },
        },
      ]).allowDiskUse(true),
    ]);

    const aggregate = aggregates[0] || { courses: [], totals: [], learners: [] };
    const courseStats = new Map(aggregate.courses.map((item) => [String(item._id), item]));
    const totals = aggregate.totals[0] || { enrollmentCount: 0, completedCount: 0 };
    const rows = courses.map((course) => {
      const stats = courseStats.get(String(course._id)) || { enrollmentCount: 0, completedCount: 0 };
      return {
        ...course,
        id: String(course._id),
        enrollmentCount: stats.enrollmentCount,
        completedCount: stats.completedCount,
        completionRate: stats.enrollmentCount
          ? Math.round((stats.completedCount / stats.enrollmentCount) * 100)
          : 0,
      };
    });

    return res.json({
      overview: {
        totalCourses: rows.length,
        publishedCourses: rows.filter((course) => course.status === 'published').length,
        totalLearners: aggregate.learners[0]?.learnerCount || 0,
        totalEnrollments: totals.enrollmentCount,
        completedEnrollments: totals.completedCount,
        completionRate: totals.enrollmentCount
          ? Math.round((totals.completedCount / totals.enrollmentCount) * 100)
          : 0,
      },
      courses: rows,
    });
  } catch (error) {
    return respondError(res, error, 'Unable to load online course analytics.', '[PLATFORM COURSE OVERVIEW ERROR]');
  }
};

exports.listCourseLearners = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.courseId)) {
      return res.status(404).json({ message: 'Course not found.' });
    }
    const page = parsePositiveInteger(req.query.page, 1, 100000, 'Page');
    const limit = parsePositiveInteger(req.query.limit, 25, 100, 'Page size');
    const status = String(req.query.status || 'all');
    if (!['all', 'enrolled', 'completed'].includes(status)) {
      return res.status(400).json({ message: 'Choose all, enrolled, or completed learners.' });
    }
    const search = String(req.query.search || '').trim().slice(0, 100);
    const course = await PlatformCourse.findById(req.params.courseId)
      .select('_id title status createdAt')
      .lean();
    if (!course) return res.status(404).json({ message: 'Course not found.' });

    const pipeline = [
      { $match: { courseId: new mongoose.Types.ObjectId(req.params.courseId) } },
      {
        $lookup: {
          from: Staff.collection.name,
          localField: 'learnerId',
          foreignField: '_id',
          as: 'learner',
        },
      },
      { $unwind: '$learner' },
      { $match: { 'learner.role': 'individual' } },
    ];
    if (status !== 'all') pipeline.push({ $match: { status } });
    if (search) {
      const expression = new RegExp(escapeRegex(search), 'i');
      pipeline.push({
        $match: {
          $or: [
            { 'learner.name': expression },
            { 'learner.email': expression },
          ],
        },
      });
    }
    pipeline.push({
      $facet: {
        total: [{ $count: 'value' }],
        learners: [
          { $sort: { enrolledAt: -1, _id: 1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          {
            $project: {
              _id: 0,
              id: { $toString: '$_id' },
              name: '$learner.name',
              email: '$learner.email',
              avatar: { $ifNull: ['$learner.photoUrl', '$learner.avatar'] },
              status: 1,
              enrolledAt: 1,
              completedAt: 1,
            },
          },
        ],
      },
    });
    const [result = { total: [], learners: [] }] = await PlatformCourseEnrollment.aggregate(pipeline)
      .allowDiskUse(true);
    const total = result.total[0]?.value || 0;
    return res.json({
      course: { id: String(course._id), title: course.title, status: course.status },
      learners: result.learners,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return respondError(res, error, 'Unable to load learners for this course.', '[PLATFORM COURSE LEARNER LIST ERROR]');
  }
};

exports.getCourseAnalytics = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.courseId)) {
      return res.status(404).json({ message: 'Course not found.' });
    }
    const range = parseDateRange(req.query);
    const course = await PlatformCourse.findById(req.params.courseId)
      .select('_id title status')
      .lean();
    if (!course) return res.status(404).json({ message: 'Course not found.' });
    const courseId = new mongoose.Types.ObjectId(req.params.courseId);
    const [enrollmentStats = { enrolled: 0, completed: 0, learnerIds: [] }] = await PlatformCourseEnrollment.aggregate([
      { $match: { courseId } },
      {
        $lookup: {
          from: Staff.collection.name,
          localField: 'learnerId',
          foreignField: '_id',
          as: 'learner',
        },
      },
      { $unwind: '$learner' },
      { $match: { 'learner.role': 'individual' } },
      {
        $group: {
          _id: null,
          enrolled: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          learnerIds: { $addToSet: '$learnerId' },
        },
      },
    ]);
    const learnerIds = enrollmentStats.learnerIds || [];
    let activeByDate = [];
    let activeLearnerCount = 0;
    let activeLearners = [];
    let activityByDate = [];
    let gradeByDate = [];
    const dateMatch = rangeMatch(range);
    const dateExpression = rangeDateExpression(range);
    if (learnerIds.length) {
      const scopedLearnerIds = mongoose.trusted({ $in: learnerIds });
      [activeByDate, activityByDate, gradeByDate, activeLearners] = await Promise.all([
        PlatformCourseActiveTime.aggregate([
          { $match: { courseId, learnerId: scopedLearnerIds, dateKey: dateMatch } },
          { $match: { activeSeconds: { $gt: 0 } } },
          { $group: { _id: { date: dateExpression, learnerId: '$learnerId' }, activeSeconds: { $sum: '$activeSeconds' } } },
          { $group: { _id: '$_id.date', activeLearners: { $sum: 1 }, activeSeconds: { $sum: '$activeSeconds' } } },
        ]),
        PlatformCourseActivity.aggregate([
          {
            $match: {
              courseId,
              learnerId: scopedLearnerIds,
              dateKey: dateMatch,
              eventType: 'lesson_completed',
            },
          },
          { $group: { _id: dateExpression, lessonsCompleted: { $sum: 1 } } },
        ]),
        PlatformCourseGradeEvent.aggregate([
          { $match: { courseId, learnerId: scopedLearnerIds, dateKey: dateMatch } },
          {
            $group: {
              _id: dateExpression,
              assignmentsGraded: { $sum: 1 },
              scorePercentTotal: { $sum: { $multiply: [{ $divide: ['$score', '$maxScore'] }, 100] } },
            },
          },
        ]),
        PlatformCourseActiveTime.aggregate([
          { $match: { courseId, learnerId: scopedLearnerIds, dateKey: dateMatch } },
          { $match: { activeSeconds: { $gt: 0 } } },
          { $group: { _id: '$learnerId' } },
          { $count: 'value' },
        ]),
      ]);
      activeLearnerCount = activeLearners[0]?.value || 0;
    }
    const activeMap = new Map(activeByDate.map((row) => [row._id, row]));
    const lessonMap = new Map(activityByDate.map((row) => [row._id, row.lessonsCompleted]));
    const gradeMap = new Map(gradeByDate.map((row) => [row._id, row]));
    const totalActiveSeconds = activeByDate.reduce((sum, row) => sum + row.activeSeconds, 0);
    const gradedCount = gradeByDate.reduce((sum, row) => sum + row.assignmentsGraded, 0);
    const scorePercentTotal = gradeByDate.reduce((sum, row) => sum + row.scorePercentTotal, 0);
    const enrolled = enrollmentStats.enrolled || 0;
    const completed = enrollmentStats.completed || 0;
    const daily = rangeDates(range, course.createdAt).map((date) => {
      const active = activeMap.get(date);
      const grades = gradeMap.get(date);
      return {
        date,
        activeLearners: active?.activeLearners || 0,
        lessonsCompleted: lessonMap.get(date) || 0,
        assignmentsGraded: grades?.assignmentsGraded || 0,
        averageScorePercent: grades
          ? zeroAverage(grades.scorePercentTotal / grades.assignmentsGraded)
          : null,
        activeSeconds: active?.activeSeconds || 0,
      };
    });
    return res.json({
      course: { id: String(course._id), title: course.title, status: course.status },
      summary: {
        enrolled,
        completed,
        completionRate: enrolled ? Math.round((completed / enrolled) * 100) : 0,
        activeLearners: activeLearnerCount,
        totalActiveSeconds,
        averageScorePercent: gradedCount ? zeroAverage(scorePercentTotal / gradedCount) : null,
      },
      bucket: range.bucket,
      daily,
    });
  } catch (error) {
    return respondError(res, error, 'Unable to load course analytics.', '[PLATFORM COURSE ANALYTICS ERROR]');
  }
};

exports.getLearnerCourseAnalytics = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.courseId) || !mongoose.isValidObjectId(req.params.learnerId)) {
      return res.status(404).json({ message: 'Course or learner not found.' });
    }
    const range = parseDateRange(req.query);
    const performancePage = parsePage(req.query, 'performance');
    const lessonPage = parsePage(req.query, 'lesson');
    const courseId = new mongoose.Types.ObjectId(req.params.courseId);
    const learnerId = new mongoose.Types.ObjectId(req.params.learnerId);
    const dateMatch = rangeMatch(range);
    const dateExpression = rangeDateExpression(range);
    const [course, learner, enrollment] = await Promise.all([
      PlatformCourse.findById(courseId).select('_id title createdAt').lean(),
      Staff.findById(learnerId).select('role name email photoUrl avatar').lean(),
      PlatformCourseEnrollment.findOne({ courseId, learnerId }).lean(),
    ]);
    if (!course || !learner || learner.role !== 'individual' || !enrollment) {
      return res.status(404).json({ message: 'Enrolled individual learner not found.' });
    }
    const [lessons, assignments, submissions, activeRows, activityRows, scoreSummary, performanceTotal, gradeEvents, lessonTotal, lessonEvents, performanceTrend, streakActiveRows, streakActivityRows] = await Promise.all([
      PlatformCourseLesson.find({ courseId, isPublished: true })
        .select('_id title orderIndex')
        .sort({ orderIndex: 1 })
        .lean(),
      PlatformCourseAssignment.find({ courseId, isPublished: true })
        .select('_id isRequired passMark')
        .lean(),
      PlatformCourseAssignmentSubmission.find({ courseId, learnerId })
        .select('assignmentId status score')
        .lean(),
      PlatformCourseActiveTime.aggregate([
        { $match: { courseId, learnerId, dateKey: dateMatch } },
        { $group: { _id: '$dateKey', activeSeconds: { $sum: '$activeSeconds' } } },
      ]),
      PlatformCourseActivity.aggregate([
        {
          $match: {
            courseId,
            learnerId,
            dateKey: dateMatch,
            eventType: mongoose.trusted({ $in: ['visit', 'lesson_completed'] }),
          },
        },
        { $group: { _id: { date: '$dateKey', type: '$eventType' }, count: { $sum: 1 } } },
      ]),
      PlatformCourseGradeEvent.aggregate([
        { $match: { courseId, learnerId, dateKey: dateMatch } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            scorePercentTotal: { $sum: { $multiply: [{ $divide: ['$score', '$maxScore'] }, 100] } },
          },
        },
      ]),
      PlatformCourseGradeEvent.countDocuments({
        courseId, learnerId, dateKey: dateMatch,
      }),
      PlatformCourseGradeEvent.find({
        courseId, learnerId, dateKey: dateMatch,
      }).select('dateKey assignmentId assignmentTitle score maxScore gradedAt')
        .sort({ gradedAt: -1, _id: -1 })
        .skip(performancePage.skip)
        .limit(performancePage.limit)
        .lean(),
      PlatformCourseActivity.countDocuments({
        courseId,
        learnerId,
        eventType: 'lesson_completed',
        dateKey: dateMatch,
      }),
      PlatformCourseActivity.find({
        courseId,
        learnerId,
        eventType: 'lesson_completed',
        dateKey: dateMatch,
      }).select('dateKey eventKey')
        .sort({ dateKey: -1, _id: -1 })
        .skip(lessonPage.skip)
        .limit(lessonPage.limit)
        .lean(),
      PlatformCourseGradeEvent.aggregate([
        { $match: { courseId, learnerId, dateKey: dateMatch } },
        {
          $group: {
            _id: dateExpression,
            count: { $sum: 1 },
            scorePercentTotal: { $sum: { $multiply: [{ $divide: ['$score', '$maxScore'] }, 100] } },
          },
        },
      ]),
      PlatformCourseActiveTime.aggregate([
        { $match: { courseId, learnerId, dateKey: { $lte: dateKeyInNairobi() }, activeSeconds: { $gt: 0 } } },
        { $group: { _id: '$dateKey' } },
      ]),
      PlatformCourseActivity.aggregate([
        {
          $match: {
            courseId,
            learnerId,
            dateKey: { $lte: dateKeyInNairobi() },
            eventType: mongoose.trusted({ $in: ['visit', 'lesson_completed'] }),
          },
        },
        { $group: { _id: '$dateKey' } },
      ]),
    ]);
    const completedIds = new Set((enrollment.completedLessonIds || []).map(String));
    const completedLessons = lessons.filter((lesson) => completedIds.has(String(lesson._id)));
    const submissionsByAssignment = new Map(submissions.map((submission) => [
      String(submission.assignmentId),
      submission,
    ]));
    const requiredAssignments = assignments.filter((assignment) => assignment.isRequired);
    const passedAssignments = requiredAssignments.filter((assignment) => {
      const submission = submissionsByAssignment.get(String(assignment._id));
      return submission?.status === 'graded' && Number(submission.score) >= assignment.passMark;
    });
    const totalRequirements = lessons.length + requiredAssignments.length;
    const completedRequirements = completedLessons.length + passedAssignments.length;
    const progressPercent = totalRequirements
      ? Math.round((completedRequirements / totalRequirements) * 100)
      : 0;
    const activeMap = new Map(activeRows.map((row) => [row._id, row.activeSeconds]));
    const activityMap = new Map();
    activityRows.forEach((row) => {
      const current = activityMap.get(row._id.date) || { visits: 0, lessonsCompleted: 0 };
      if (row._id.type === 'visit') current.visits = row.count;
      if (row._id.type === 'lesson_completed') current.lessonsCompleted = row.count;
      activityMap.set(row._id.date, current);
    });
    const gradeCountsByDate = await PlatformCourseGradeEvent.aggregate([
      { $match: { courseId, learnerId, dateKey: dateMatch } },
      { $group: { _id: '$dateKey', count: { $sum: 1 } } },
    ]);
    const gradeCountMap = new Map(gradeCountsByDate.map((row) => [row._id, row.count]));
    const activeDates = new Set([
      ...streakActiveRows.map((row) => row._id),
      ...streakActivityRows.map((row) => row._id),
    ]);
    const timelineDates = rangeDates(range, enrollment.enrolledAt || course.createdAt);
    const activity = timelineDates.map((date) => {
      const month = range.bucket === 'month';
      const matchingActivity = month
        ? [...activityMap.entries()].filter(([day]) => day.startsWith(date))
        : [[date, activityMap.get(date) || { visits: 0, lessonsCompleted: 0 }]];
      const matchingActive = month
        ? activeRows.filter((row) => row._id.startsWith(date))
        : activeRows.filter((row) => row._id === date);
      const matchingGrades = month
        ? gradeCountsByDate.filter((row) => row._id.startsWith(date))
        : gradeCountsByDate.filter((row) => row._id === date);
      return {
        date,
        visits: matchingActivity.reduce((sum, [, counts]) => sum + counts.visits, 0),
        lessonsCompleted: matchingActivity.reduce((sum, [, counts]) => sum + counts.lessonsCompleted, 0),
        assignmentsGraded: matchingGrades.reduce((sum, row) => sum + row.count, 0),
        activeSeconds: matchingActive.reduce((sum, row) => sum + row.activeSeconds, 0),
      };
    });
    let longestStreak = 0;
    let currentStreak = 0;
    let previousDate = '';
    [...activeDates].sort().forEach((date) => {
      currentStreak = previousDate
        && dateKeyInNairobi(new Date(Date.parse(`${previousDate}T00:00:00Z`) + 86400000)) === date
        ? currentStreak + 1
        : 1;
      longestStreak = Math.max(longestStreak, currentStreak);
      previousDate = date;
    });
    let streakDays = 0;
    let streakCursor = dateKeyInNairobi();
    while (activeDates.has(streakCursor)) {
      streakDays += 1;
      streakCursor = dateKeyInNairobi(new Date(Date.parse(`${streakCursor}T00:00:00Z`) - 86400000));
    }
    const lessonIds = lessonEvents.map((event) => event.eventKey.replace(/^lesson:/, ''))
      .filter((id) => mongoose.isValidObjectId(id));
    const lessonTitles = lessonIds.length
      ? await PlatformCourseLesson.find({ _id: mongoose.trusted({ $in: lessonIds }), courseId })
        .select('_id title')
        .lean()
      : [];
    const titlesById = new Map(lessonTitles.map((lesson) => [String(lesson._id), lesson.title]));
    const scoreSummaryRow = scoreSummary[0];
    return res.json({
      course: { id: String(course._id), title: course.title },
      learner: {
        id: String(learner._id),
        name: learner.name || '',
        email: learner.email || '',
        avatar: learner.photoUrl || learner.avatar || '',
      },
      enrollment: {
        status: enrollment.status,
        enrolledAt: enrollment.enrolledAt || null,
        completedAt: enrollment.completedAt || null,
        progressPercent,
        completedLessons: completedLessons.length,
        totalLessons: lessons.length,
      },
      summary: {
        totalActiveSeconds: activeRows.reduce((sum, row) => sum + row.activeSeconds, 0),
        streakDays,
        longestStreak,
        averageScorePercent: scoreSummaryRow
          ? zeroAverage(scoreSummaryRow.scorePercentTotal / scoreSummaryRow.count)
          : null,
      },
      bucket: range.bucket,
      activity,
      performanceTrend: performanceTrend.map((row) => ({
        date: row._id,
        scorePercent: zeroAverage(row.scorePercentTotal / row.count),
        assignmentsGraded: row.count,
      })),
      performance: gradeEvents.map((event) => ({
        date: event.dateKey,
        assignmentId: String(event.assignmentId),
        assignmentTitle: event.assignmentTitle,
        score: event.score,
        maxScore: event.maxScore,
        scorePercent: zeroAverage((event.score / event.maxScore) * 100),
        gradedAt: event.gradedAt,
      })),
      lessonCompletions: lessonEvents.map((event) => {
        const lessonId = event.eventKey.replace(/^lesson:/, '');
        return {
          date: event.dateKey,
          lessonId,
          title: titlesById.get(lessonId) || '',
        };
      }),
      pagination: {
        performance: {
          page: performancePage.page,
          limit: performancePage.limit,
          total: performanceTotal,
          totalPages: Math.ceil(performanceTotal / performancePage.limit),
        },
        lessonCompletions: {
          page: lessonPage.page,
          limit: lessonPage.limit,
          total: lessonTotal,
          totalPages: Math.ceil(lessonTotal / lessonPage.limit),
        },
      },
    });
  } catch (error) {
    return respondError(res, error, 'Unable to load learner course analytics.', '[PLATFORM LEARNER ANALYTICS ERROR]');
  }
};

exports.listAllCourseLearners = async (req, res) => {
  try {
    const page = parsePositiveInteger(req.query.page, 1, 100000, 'Page');
    const limit = parsePositiveInteger(req.query.limit, 25, 100, 'Page size');
    const search = String(req.query.search || '').trim().slice(0, 100);
    const pipeline = [
      {
        $lookup: {
          from: Staff.collection.name,
          localField: 'learnerId',
          foreignField: '_id',
          as: 'learner',
        },
      },
      { $unwind: '$learner' },
      { $match: { 'learner.role': 'individual' } },
    ];
    if (search) {
      const expression = new RegExp(escapeRegex(search), 'i');
      pipeline.push({
        $match: {
          $or: [
            { 'learner.name': expression },
            { 'learner.email': expression },
          ],
        },
      });
    }
    pipeline.push(
      {
        $group: {
          _id: '$learnerId',
          name: { $first: '$learner.name' },
          email: { $first: '$learner.email' },
          avatar: { $first: { $ifNull: ['$learner.photoUrl', '$learner.avatar'] } },
          courseIds: { $addToSet: '$courseId' },
          enrollments: { $sum: 1 },
          completedCourses: {
            $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
          },
          lastEnrolledAt: { $max: '$enrolledAt' },
        },
      },
      {
        $facet: {
          total: [{ $count: 'value' }],
          learners: [
            { $sort: { lastEnrolledAt: -1, name: 1 } },
            { $skip: (page - 1) * limit },
            { $limit: limit },
            {
              $project: {
                _id: 0,
                id: { $toString: '$_id' },
                name: 1,
                email: 1,
                avatar: 1,
                courseCount: { $size: '$courseIds' },
                enrollments: 1,
                completedCourses: 1,
                lastEnrolledAt: 1,
              },
            },
          ],
        },
      }
    );
    const [result = { total: [], learners: [] }] = await PlatformCourseEnrollment.aggregate(pipeline)
      .allowDiskUse(true);
    const total = result.total[0]?.value || 0;
    return res.json({
      learners: result.learners,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    return respondError(res, error, 'Unable to load online course learners.', '[PLATFORM LEARNER DIRECTORY ERROR]');
  }
};

exports.getLearnerPlatformAnalytics = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.learnerId)) {
      return res.status(404).json({ message: 'Learner not found.' });
    }
    const range = parseDateRange(req.query);
    const learnerId = new mongoose.Types.ObjectId(req.params.learnerId);
    const [learner, enrollments] = await Promise.all([
      Staff.findById(learnerId).select('role name email photoUrl avatar').lean(),
      PlatformCourseEnrollment.find({ learnerId }).lean(),
    ]);
    if (!learner || learner.role !== 'individual' || !enrollments.length) {
      return res.status(404).json({ message: 'Enrolled individual learner not found.' });
    }

    const courseIds = enrollments.map((enrollment) => enrollment.courseId);
    const dateMatch = rangeMatch(range);
    const dateExpression = rangeDateExpression(range);
    const [
      courses,
      lessons,
      assignments,
      submissions,
      activeRows,
      activityRows,
      gradeRows,
      streakActiveRows,
      streakActivityRows,
    ] = await Promise.all([
      PlatformCourse.find({ _id: mongoose.trusted({ $in: courseIds }) })
        .select('_id title category level status createdAt')
        .lean(),
      PlatformCourseLesson.find({
        courseId: mongoose.trusted({ $in: courseIds }),
        isPublished: true,
      }).select('_id courseId').lean(),
      PlatformCourseAssignment.find({
        courseId: mongoose.trusted({ $in: courseIds }),
        isPublished: true,
      }).select('_id courseId isRequired passMark').lean(),
      PlatformCourseAssignmentSubmission.find({
        learnerId,
        courseId: mongoose.trusted({ $in: courseIds }),
      }).select('courseId assignmentId status score').lean(),
      PlatformCourseActiveTime.aggregate([
        { $match: { learnerId, courseId: mongoose.trusted({ $in: courseIds }), dateKey: dateMatch } },
        { $group: { _id: { courseId: '$courseId', date: '$dateKey' }, activeSeconds: { $sum: '$activeSeconds' } } },
      ]),
      PlatformCourseActivity.aggregate([
        {
          $match: {
            learnerId,
            courseId: mongoose.trusted({ $in: courseIds }),
            dateKey: dateMatch,
            eventType: mongoose.trusted({ $in: ['visit', 'lesson_completed'] }),
          },
        },
        { $group: { _id: { courseId: '$courseId', date: '$dateKey', type: '$eventType' }, count: { $sum: 1 } } },
      ]),
      PlatformCourseGradeEvent.aggregate([
        { $match: { learnerId, courseId: mongoose.trusted({ $in: courseIds }), dateKey: dateMatch } },
        {
          $group: {
            _id: { courseId: '$courseId', date: dateExpression },
            count: { $sum: 1 },
            scorePercentTotal: { $sum: { $multiply: [{ $divide: ['$score', '$maxScore'] }, 100] } },
          },
        },
      ]),
      PlatformCourseActiveTime.aggregate([
        {
          $match: {
            learnerId,
            courseId: mongoose.trusted({ $in: courseIds }),
            dateKey: { $lte: dateKeyInNairobi() },
            activeSeconds: { $gt: 0 },
          },
        },
        { $group: { _id: { courseId: '$courseId', date: '$dateKey' } } },
      ]),
      PlatformCourseActivity.aggregate([
        {
          $match: {
            learnerId,
            courseId: mongoose.trusted({ $in: courseIds }),
            dateKey: { $lte: dateKeyInNairobi() },
            eventType: mongoose.trusted({ $in: ['visit', 'lesson_completed'] }),
          },
        },
        { $group: { _id: { courseId: '$courseId', date: '$dateKey' } } },
      ]),
    ]);

    const courseById = new Map(courses.map((course) => [String(course._id), course]));
    const enrollmentByCourse = new Map(enrollments.map((enrollment) => [String(enrollment.courseId), enrollment]));
    const activityByCourseDate = new Map();
    activityRows.forEach((row) => {
      const key = `${row._id.courseId}:${row._id.date}`;
      const current = activityByCourseDate.get(key) || { visits: 0, lessonsCompleted: 0 };
      if (row._id.type === 'visit') current.visits = row.count;
      if (row._id.type === 'lesson_completed') current.lessonsCompleted = row.count;
      activityByCourseDate.set(key, current);
    });
    const activeTimeByCourseDate = new Map(activeRows.map((row) => [
      `${row._id.courseId}:${row._id.date}`,
      row.activeSeconds,
    ]));
    const gradesByCourseDate = new Map(gradeRows.map((row) => [
      `${row._id.courseId}:${row._id.date}`,
      row,
    ]));
    const assignmentsByCourse = new Map();
    assignments.forEach((assignment) => {
      const key = String(assignment.courseId);
      if (!assignmentsByCourse.has(key)) assignmentsByCourse.set(key, []);
      if (assignment.isRequired) assignmentsByCourse.get(key).push(assignment);
    });
    const submissionsByCourseAssignment = new Map(submissions.map((submission) => [
      `${submission.courseId}:${submission.assignmentId}`,
      submission,
    ]));
    const lessonsByCourse = new Map();
    lessons.forEach((lesson) => {
      const key = String(lesson.courseId);
      lessonsByCourse.set(key, (lessonsByCourse.get(key) || 0) + 1);
    });
    const activeDatesByCourse = new Map();
    const courseStats = courseIds.map((courseId) => {
      const id = String(courseId);
      const course = courseById.get(id);
      const enrollment = enrollmentByCourse.get(id);
      if (!course || !enrollment) return null;
      const activeDates = new Set();
      let totalActiveSeconds = 0;
      activeRows.forEach((row) => {
        if (String(row._id.courseId) === id) totalActiveSeconds += row.activeSeconds;
      });
      streakActiveRows.forEach((row) => {
        if (String(row._id.courseId) === id) activeDates.add(row._id.date);
      });
      streakActivityRows.forEach((row) => {
        if (String(row._id.courseId) === id) activeDates.add(row._id.date);
      });
      activeDatesByCourse.set(id, activeDates);
      const sortedDates = [...activeDates].sort();
      let longestStreak = 0;
      let currentStreak = 0;
      let previousDate = '';
      sortedDates.forEach((date) => {
        currentStreak = previousDate
          && dateKeyInNairobi(new Date(Date.parse(`${previousDate}T00:00:00Z`) + 86400000)) === date
          ? currentStreak + 1
          : 1;
        longestStreak = Math.max(longestStreak, currentStreak);
        previousDate = date;
      });
      let streakDays = 0;
      let streakCursor = dateKeyInNairobi();
      while (activeDates.has(streakCursor)) {
        streakDays += 1;
        streakCursor = dateKeyInNairobi(new Date(Date.parse(`${streakCursor}T00:00:00Z`) - 86400000));
      }
      const requiredAssignments = assignmentsByCourse.get(id) || [];
      const passedAssignments = requiredAssignments.filter((assignment) => {
        const submission = submissionsByCourseAssignment.get(`${id}:${assignment._id}`);
        return submission?.status === 'graded' && Number(submission.score) >= assignment.passMark;
      }).length;
      const totalLessons = lessonsByCourse.get(id) || 0;
      const completedLessons = (enrollment.completedLessonIds || []).length;
      const totalRequirements = totalLessons + requiredAssignments.length;
      const progressPercent = totalRequirements
        ? Math.round(((completedLessons + passedAssignments) / totalRequirements) * 100)
        : (enrollment.status === 'completed' ? 100 : 0);
      const gradeSummary = gradeRows
        .filter((row) => String(row._id.courseId) === id)
        .reduce((summary, row) => ({
          count: summary.count + row.count,
          scorePercentTotal: summary.scorePercentTotal + row.scorePercentTotal,
        }), { count: 0, scorePercentTotal: 0 });
      return {
        id,
        title: course.title,
        category: course.category || '',
        level: course.level || '',
        status: enrollment.status,
        enrolledAt: enrollment.enrolledAt || null,
        completedAt: enrollment.completedAt || null,
        progressPercent,
        completedLessons,
        totalLessons,
        totalActiveSeconds,
        streakDays,
        longestStreak,
        averageScorePercent: gradeSummary.count
          ? zeroAverage(gradeSummary.scorePercentTotal / gradeSummary.count)
          : null,
      };
    }).filter(Boolean);

    const earliestEnrollment = enrollments.reduce((earliest, enrollment) => (
      !earliest || enrollment.enrolledAt < earliest ? enrollment.enrolledAt : earliest
    ), null);
    const timelineDates = rangeDates(range, earliestEnrollment);
    const timelineByCourseDate = new Map();
    const timelineEntry = (courseId, date) => {
      const key = `${courseId}:${date}`;
      if (!timelineByCourseDate.has(key)) {
        timelineByCourseDate.set(key, {
          date,
          courseId,
          activeSeconds: 0,
          visits: 0,
          lessonsCompleted: 0,
          assignmentsGraded: 0,
          scorePercentTotal: 0,
        });
      }
      return timelineByCourseDate.get(key);
    };
    const dateBucket = (date) => (range.bucket === 'month' ? date.slice(0, 7) : date);
    activeRows.forEach((row) => {
      timelineEntry(String(row._id.courseId), dateBucket(row._id.date)).activeSeconds += row.activeSeconds;
    });
    activityByCourseDate.forEach((activity, key) => {
      const splitAt = key.indexOf(':');
      const courseId = key.slice(0, splitAt);
      const date = key.slice(splitAt + 1);
      const row = timelineEntry(courseId, dateBucket(date));
      row.visits += activity.visits;
      row.lessonsCompleted += activity.lessonsCompleted;
    });
    gradeRows.forEach((grade) => {
      const row = timelineEntry(String(grade._id.courseId), grade._id.date);
      row.assignmentsGraded += grade.count;
      row.scorePercentTotal += grade.scorePercentTotal;
    });
    const timeline = [];
    timelineDates.forEach((date) => {
      courseStats.forEach((course) => {
        const row = timelineByCourseDate.get(`${course.id}:${date}`) || {};
        timeline.push({
          date,
          courseId: course.id,
          activeSeconds: row.activeSeconds || 0,
          visits: row.visits || 0,
          lessonsCompleted: row.lessonsCompleted || 0,
          assignmentsGraded: row.assignmentsGraded || 0,
          averageScorePercent: row.assignmentsGraded
            ? zeroAverage(row.scorePercentTotal / row.assignmentsGraded)
            : null,
        });
      });
    });
    const totalActiveSeconds = courseStats.reduce((sum, course) => sum + course.totalActiveSeconds, 0);
    const gradeSummary = gradeRows.reduce((summary, row) => ({
      count: summary.count + row.count,
      scorePercentTotal: summary.scorePercentTotal + row.scorePercentTotal,
    }), { count: 0, scorePercentTotal: 0 });
    const averageScorePercent = gradeSummary.count
      ? zeroAverage(gradeSummary.scorePercentTotal / gradeSummary.count)
      : null;
    const activeDates = [...activeDatesByCourse.values()].flatMap((dates) => [...dates]).sort();
    let longestStreak = 0;
    let currentStreak = 0;
    let previousDate = '';
    [...new Set(activeDates)].forEach((date) => {
      currentStreak = previousDate
        && dateKeyInNairobi(new Date(Date.parse(`${previousDate}T00:00:00Z`) + 86400000)) === date
        ? currentStreak + 1
        : 1;
      longestStreak = Math.max(longestStreak, currentStreak);
      previousDate = date;
    });
    let streakDays = 0;
    let streakCursor = dateKeyInNairobi();
    const uniqueActiveDates = new Set(activeDates);
    while (uniqueActiveDates.has(streakCursor)) {
      streakDays += 1;
      streakCursor = dateKeyInNairobi(new Date(Date.parse(`${streakCursor}T00:00:00Z`) - 86400000));
    }
    return res.json({
      learner: {
        id: String(learner._id),
        name: learner.name || '',
        email: learner.email || '',
        avatar: learner.photoUrl || learner.avatar || '',
      },
      summary: {
        courseCount: courseStats.length,
        completedCourses: courseStats.filter((course) => course.status === 'completed').length,
        totalActiveSeconds,
        averageScorePercent,
        streakDays,
        longestStreak,
      },
      bucket: range.bucket,
      courses: courseStats,
      timeline,
    });
  } catch (error) {
    return respondError(res, error, 'Unable to load learner analytics across courses.', '[PLATFORM LEARNER PLATFORM ANALYTICS ERROR]');
  }
};

exports.listCourseTaxonomyOptions = async (req, res) => {
  try {
    return res.json({ options: await listOptions({ createdBy: req.user._id }) });
  } catch (error) {
    return respondError(res, error, 'Unable to load course options.', '[PLATFORM COURSE OPTIONS LIST ERROR]');
  }
};

exports.createCourseTaxonomyOption = async (req, res) => {
  try {
    const option = await createOption({
      type: req.body?.type,
      value: req.body?.value,
      createdBy: req.user._id,
    });
    return res.status(201).json({ option });
  } catch (error) {
    return respondError(res, error, 'Unable to create the course option.', '[PLATFORM COURSE OPTION CREATE ERROR]');
  }
};

exports.updateCourseTaxonomyOption = async (req, res) => {
  try {
    const option = await setOptionActive(req.params.optionId, req.body?.isActive);
    return res.json({ option });
  } catch (error) {
    return respondError(res, error, 'Unable to update the course option.', '[PLATFORM COURSE OPTION UPDATE ERROR]');
  }
};