const PlatformCourseGradeEvent = require('../models/PlatformCourseGradeEvent');
const { dateKeyInNairobi } = require('./platformCourseLearningService');

async function recordGradeEvent({ courseId, learnerId, assignment, score, gradedAt = new Date() }) {
  return PlatformCourseGradeEvent.create({
    courseId,
    learnerId,
    assignmentId: assignment._id,
    assignmentTitle: assignment.title,
    score,
    maxScore: assignment.maxScore,
    gradedAt,
    dateKey: dateKeyInNairobi(gradedAt),
  });
}

module.exports = { recordGradeEvent };
