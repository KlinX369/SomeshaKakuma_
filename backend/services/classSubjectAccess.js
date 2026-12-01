const mongoose = require('mongoose');
const Staff = require('../models/Schema');
const ClassSubject = require('../models/ClassSubject');
const Enrollment = require('../models/Enrollment');
const Subject = require('../models/Subject');
const Topic = require('../models/Topic');

const fail = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

function assertObjectId(value, label) {
  if (!mongoose.isValidObjectId(value)) throw fail(400, `${label} is invalid.`);
}

async function getStudentClassSubjectIds(user) {
  const student = await Staff.findOne({
    _id: user._id,
    schoolId: user.schoolId,
    role: 'student',
    isActive: true,
  }).select('streamId').lean();
  if (!student?.streamId) throw fail(403, 'A class stream is required to access this subject.');

  const [classSubjects, enrollment, compulsory] = await Promise.all([
    ClassSubject.find({
      schoolId: user.schoolId,
      classStreamId: student.streamId,
    }).select('_id subjectId').lean(),
    Enrollment.findOne({
      schoolId: user.schoolId,
      studentId: student._id,
      streamId: student.streamId,
    }).select('enrolledClassSubjectIds enrolledSubjectIds').lean(),
    Subject.find({ schoolId: user.schoolId, isCompulsory: true }).select('_id').lean(),
  ]);
  const enrolledClassSubjects = new Set((enrollment?.enrolledClassSubjectIds || []).map(String));
  const enrolledSubjects = new Set((enrollment?.enrolledSubjectIds || []).map(String));
  const compulsoryIds = new Set(compulsory.map((item) => String(item._id)));

  return classSubjects
    .filter((item) => (
      enrolledClassSubjects.has(String(item._id)) ||
      enrolledSubjects.has(String(item.subjectId)) ||
      compulsoryIds.has(String(item.subjectId))
    ))
    .map((item) => String(item._id));
}

async function assertClassSubjectAccess(user, classSubjectId) {
  assertObjectId(classSubjectId, 'Class subject ID');
  if (!user?.schoolId) throw fail(403, 'Your account is not assigned to a school.');
  if (user.role === 'student') {
    const ids = await getStudentClassSubjectIds(user);
    if (!ids.includes(String(classSubjectId))) throw fail(403, 'You are not enrolled in this subject.');
    return ClassSubject.findOne({
      _id: classSubjectId,
      schoolId: user.schoolId,
    }).lean();
  }
  if (user.role === 'instructor' || user.role === 'tutor') {
    const classSubject = await ClassSubject.findOne({
      _id: classSubjectId,
      schoolId: user.schoolId,
    }).lean();
    if (!classSubject) throw fail(404, 'Class subject not found.');
    const assigned = String(classSubject.instructorId || '') === String(user._id);
    const teachesTopic = assigned || await Topic.exists({
      schoolId: user.schoolId,
      classSubjectId,
      instructorId: user._id,
    });
    if (!teachesTopic) throw fail(403, 'You do not teach this subject.');
    return classSubject;
  }
  throw fail(403, 'Your role cannot access class discussions.');
}

async function assertDiscussionSpaceAccess(user, space) {
  if (!space || String(space.schoolId) !== String(user.schoolId)) {
    throw fail(404, 'Discussion not found.');
  }
  await assertClassSubjectAccess(user, space.classSubjectId);
  if (space.scopeType !== 'subject') {
    const Model = space.scopeType === 'material'
      ? require('../models/Material')
      : require('../models/Assignment');
    const item = await Model.findOne({
      _id: space.scopeId,
      schoolId: user.schoolId,
      discussionEnabled: true,
      ...(space.scopeType === 'assignment' ? { isPublished: true } : {}),
    }).lean();
    if (!item) throw fail(404, 'This discussion is no longer available.');
  }
  return space;
}

async function assertConversationAccess(user, conversation) {
  if (!conversation || String(conversation.schoolId) !== String(user.schoolId)) {
    throw fail(404, 'Conversation not found.');
  }
  if (
    String(conversation.studentId) === String(user._id) ||
    String(conversation.instructorId) === String(user._id)
  ) {
    await assertClassSubjectAccess(user, conversation.classSubjectId);
    return conversation;
  }
  throw fail(403, 'You are not a participant in this conversation.');
}

module.exports = {
  assertObjectId,
  assertClassSubjectAccess,
  assertDiscussionSpaceAccess,
  assertConversationAccess,
  getStudentClassSubjectIds,
  fail,
};
