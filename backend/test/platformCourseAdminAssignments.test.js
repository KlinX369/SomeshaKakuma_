const assert = require('node:assert/strict');
const test = require('node:test');
const PlatformCourse = require('../models/PlatformCourse');
const PlatformCourseAssignment = require('../models/PlatformCourseAssignment');
const PlatformCourseAssignmentSubmission = require('../models/PlatformCourseAssignmentSubmission');
const controller = require('../controllers/individualLearningController');

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test('System Admin can create a draft course assignment', async (t) => {
  const originals = {
    courseFindById: PlatformCourse.findById,
    assignmentCreate: PlatformCourseAssignment.create,
  };
  let created;
  PlatformCourse.findById = () => ({ select: async () => ({ _id: 'course-id' }) });
  PlatformCourseAssignment.create = async (fields) => {
    created = fields;
    return fields;
  };
  t.after(() => {
    PlatformCourse.findById = originals.courseFindById;
    PlatformCourseAssignment.create = originals.assignmentCreate;
  });

  const res = response();
  await controller.createAssignment({
    params: { courseId: 'course-id' },
    body: { title: 'Draft task', maxScore: 10, passMark: 5, isPublished: false },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(created.isPublished, false);
});

test('System Admin cannot lower an assignment maximum below an existing grade', async (t) => {
  const originals = {
    assignmentFindOne: PlatformCourseAssignment.findOne,
    submissionExists: PlatformCourseAssignmentSubmission.exists,
  };
  let saved = false;
  PlatformCourseAssignment.findOne = async () => ({
    _id: 'assignment-id',
    maxScore: 100,
    passMark: 50,
    save: async () => { saved = true; },
  });
  PlatformCourseAssignmentSubmission.exists = async () => true;
  t.after(() => {
    PlatformCourseAssignment.findOne = originals.assignmentFindOne;
    PlatformCourseAssignmentSubmission.exists = originals.submissionExists;
  });

  const res = response();
  await controller.updateAssignment({
    params: { courseId: 'course-id', assignmentId: 'assignment-id' },
    body: { maxScore: 40, passMark: 20 },
  }, res);

  assert.equal(res.statusCode, 409);
  assert.equal(saved, false);
});
