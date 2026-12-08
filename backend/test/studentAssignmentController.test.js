const assert = require('node:assert/strict');
const test = require('node:test');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const ClassSubject = require('../models/ClassSubject');
const Enrollment = require('../models/Enrollment');
const Topic = require('../models/Topic');
const Staff = require('../models/Schema');
const notifications = require('../controllers/notificationController');

const originalNotify = notifications.notify;
notifications.notify = async () => {};
const controller = require('../controllers/studentMaterialsController');

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

function stubEnrolledStudentAssignment(t, assignment) {
  const originals = {
    assignmentFindOne: Assignment.findOne,
    submissionFindOne: AssignmentSubmission.findOne,
    submissionCreate: AssignmentSubmission.create,
    topicFindOne: Topic.findOne,
    staffFindOne: Staff.findOne,
    staffFindById: Staff.findById,
    classSubjectFindOne: ClassSubject.findOne,
    enrollmentFindOne: Enrollment.findOne,
  };
  let created;
  Assignment.findOne = () => ({ lean: async () => assignment });
  AssignmentSubmission.findOne = async () => null;
  AssignmentSubmission.create = async (data) => {
    created = { _id: 'submission-id', ...data };
    return created;
  };
  Topic.findOne = () => ({
    lean: async () => ({ _id: 'topic-id', classSubjectId: 'class-subject-id' }),
  });
  Staff.findOne = () => ({
    select() { return this; },
    lean: async () => ({ streamId: 'stream-id' }),
  });
  Staff.findById = () => ({ lean: async () => ({ name: 'Student' }) });
  ClassSubject.findOne = () => ({
    select() { return this; },
    lean: async () => ({ subjectId: 'subject-id' }),
  });
  Enrollment.findOne = () => ({
    lean: async () => ({ enrolledClassSubjectIds: ['class-subject-id'], enrolledSubjectIds: [] }),
  });
  t.after(() => {
    Assignment.findOne = originals.assignmentFindOne;
    AssignmentSubmission.findOne = originals.submissionFindOne;
    AssignmentSubmission.create = originals.submissionCreate;
    Topic.findOne = originals.topicFindOne;
    Staff.findOne = originals.staffFindOne;
    Staff.findById = originals.staffFindById;
    ClassSubject.findOne = originals.classSubjectFindOne;
    Enrollment.findOne = originals.enrollmentFindOne;
    notifications.notify = originalNotify;
  });
  return () => created;
}

test('student choice answers are saved and automatically graded', async (t) => {
  const assignment = {
    _id: 'assignment-id',
    schoolId: 'school-id',
    topicId: 'topic-id',
    instructorId: 'instructor-id',
    isPublished: true,
    submissionType: 'text',
    maxScore: 5,
    questions: [
      {
        _id: 'single-question',
        type: 'single_choice',
        text: 'Choose one.',
        points: 2,
        orderIndex: 0,
        options: [{ text: 'A', isCorrect: false }, { text: 'B', isCorrect: true }],
        blankAnswers: [],
      },
      {
        _id: 'multi-question',
        type: 'multiple_choice',
        text: 'Choose all that apply.',
        points: 3,
        orderIndex: 1,
        options: [
          { text: 'A', isCorrect: true },
          { text: 'B', isCorrect: false },
          { text: 'C', isCorrect: true },
        ],
        blankAnswers: [],
      },
    ],
  };
  const getCreated = stubEnrolledStudentAssignment(t, assignment);
  const res = response();

  await controller.submitAssignment({
    params: { id: 'assignment-id' },
    user: { _id: 'student-id', schoolId: 'school-id' },
    body: {
      answers: [
        { questionId: 'single-question', selectedOptionIndexes: [1] },
        { questionId: 'multi-question', selectedOptionIndexes: [0, 2] },
      ],
      files: [],
    },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(getCreated().status, 'graded');
  assert.equal(getCreated().score, 5);
  assert.equal(getCreated().answers.length, 2);
  assert.equal(getCreated().feedback, 'Automatically graded.');
  assert.match(res.body.message, /automatically graded/i);
});

test('student submissions reject incomplete question sets', async (t) => {
  const assignment = {
    _id: 'assignment-id',
    schoolId: 'school-id',
    topicId: 'topic-id',
    isPublished: true,
    submissionType: 'text',
    questions: [{
      _id: 'single-question',
      type: 'single_choice',
      text: 'Choose one.',
      points: 1,
      orderIndex: 0,
      options: [{ text: 'A', isCorrect: false }, { text: 'B', isCorrect: true }],
      blankAnswers: [],
    }],
  };
  const getCreated = stubEnrolledStudentAssignment(t, assignment);
  const res = response();

  await controller.submitAssignment({
    params: { id: 'assignment-id' },
    user: { _id: 'student-id', schoolId: 'school-id' },
    body: { answers: [], files: [] },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(getCreated(), undefined);
});

test('student submissions reject file URLs belonging to another student', async (t) => {
  const assignment = {
    _id: 'assignment-id',
    schoolId: 'school-id',
    topicId: 'topic-id',
    isPublished: true,
    submissionType: 'file',
    questions: [],
  };
  const getCreated = stubEnrolledStudentAssignment(t, assignment);
  const res = response();

  await controller.submitAssignment({
    params: { id: 'assignment-id' },
    user: { _id: 'student-id', schoolId: 'school-id' },
    body: {
      files: [{
        fileUrl: '/uploads/assignment_submit/school-id/other-student/work.pdf',
        fileName: 'work.pdf',
        fileSize: 1024,
        mimeType: 'application/pdf',
      }],
    },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(getCreated(), undefined);
});

test('student assignment detail does not expose choice keys or fill-in answers', async (t) => {
  const assignment = {
    _id: 'assignment-id',
    schoolId: 'school-id',
    topicId: 'topic-id',
    isPublished: true,
    questions: [
      {
        _id: 'single-question',
        type: 'single_choice',
        text: 'Choose one.',
        points: 1,
        orderIndex: 0,
        options: [{ text: 'A', isCorrect: true }, { text: 'B', isCorrect: false }],
        blankAnswers: [],
      },
      {
        _id: 'fill-question',
        type: 'fill_in_blank',
        text: 'Complete the blank.',
        points: 1,
        orderIndex: 1,
        options: [],
        blankAnswers: ['answer-key'],
      },
    ],
  };
  stubEnrolledStudentAssignment(t, assignment);
  AssignmentSubmission.findOne = () => ({ lean: async () => null });
  const res = response();

  await controller.getAssignment({
    params: { id: 'assignment-id' },
    user: { _id: 'student-id', schoolId: 'school-id' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.assignment.questions[0].options[0].isCorrect, undefined);
  assert.equal(res.body.assignment.questions[1].blankCount, 1);
  assert.equal(res.body.assignment.questions[1].blankAnswers, undefined);
});

test('students cannot download another student\'s assignment submission file', async (t) => {
  const originalSubmissionFind = AssignmentSubmission.find;
  const originalAssignmentFind = Assignment.find;
  const schoolId = '507f1f77bcf86cd799439011';
  const ownerId = '507f191e810c19729de860ea';
  const assignmentId = '507f191e810c19729de860eb';
  const fileName = 'submission.pdf';
  AssignmentSubmission.find = () => ({
    select() { return this; },
    lean: async () => [{
      assignmentId,
      studentId: ownerId,
      files: [{
        fileUrl: `/uploads/assignment_submit/${schoolId}/${ownerId}/${fileName}`,
        fileName,
      }],
    }],
  });
  Assignment.find = () => ({
    select() { return this; },
    lean: async () => [{ _id: assignmentId, instructorId: '507f191e810c19729de860ec' }],
  });
  t.after(() => {
    AssignmentSubmission.find = originalSubmissionFind;
    Assignment.find = originalAssignmentFind;
  });
  const res = response();

  await controller.downloadAssignmentFile({
    params: { schoolId, studentId: ownerId, fileName },
    user: { _id: '507f191e810c19729de860ed', schoolId, role: 'student' },
  }, res);

  assert.equal(res.statusCode, 404);
  assert.match(res.body.message, /not found/i);
});
