const Topic = require('../models/Topic');
const Material = require('../models/Material');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const ClassSubject = require('../models/ClassSubject');
const Staff = require('../models/Schema');
const Enrollment = require('../models/Enrollment');
const Subject = require('../models/Subject');          // ✨ FIX: needed for compulsory union
const { notify } = require('./notificationController');
const { getProtectedMaterialUrl } = require('../services/courseRagService');

const respondError = (res, error, fallback, tag) => {
  const status = error?.statusCode || 500;
  if (status >= 500) console.error(tag, error);
  return res.status(status).json({ message: error?.statusCode ? error.message : (fallback || 'Request failed.') });
};

async function assertEnrolledInAssignment(req, assignment) {
  const topic = await Topic.findOne({ _id: assignment.topicId, schoolId: req.user.schoolId }).lean();
  if (!topic) { const e = new Error('Topic not found.'); e.statusCode = 404; throw e; }

  const student = await Staff.findOne({
    _id: req.user._id,
    schoolId: req.user.schoolId,
    role: 'student',
  }).select('streamId').lean();
  if (!student?.streamId) {
    const e = new Error('Student is not assigned to a stream.');
    e.statusCode = 403;
    throw e;
  }

  const classSubject = await ClassSubject.findOne({
    _id: topic.classSubjectId,
    schoolId: req.user.schoolId,
    classStreamId: student.streamId,
  }).select('subjectId').lean();
  if (!classSubject) {
    const e = new Error('You are not enrolled in this subject.');
    e.statusCode = 403;
    throw e;
  }

  const enrollment = await Enrollment.findOne({
    studentId: student._id,
    schoolId: req.user.schoolId,
    streamId: student.streamId,
  }).lean();
  const enrolledCS = (enrollment?.enrolledClassSubjectIds || []).map(String);
  const enrolledSubjects = (enrollment?.enrolledSubjectIds || []).map(String);

  const subjectId = String(classSubject.subjectId);

  const hasCS = enrolledCS.includes(String(topic.classSubjectId));
  const hasSubject = enrolledSubjects.includes(subjectId);

  let isCompulsory = false;
  if (!hasCS && !hasSubject) {
    const subj = await Subject.findOne({
      _id: classSubject.subjectId,
      schoolId: req.user.schoolId,
      isCompulsory: true,
    }).lean();
    isCompulsory = Boolean(subj);
  }

  if (!hasCS && !hasSubject && !isCompulsory) {
    const e = new Error('You are not enrolled in this subject.');
    e.statusCode = 403;
    throw e;
  }
}

exports.listPublishedContent = async (req, res) => {
  try {
    const student = await Staff.findById(req.user._id).lean();
    if (!student?.streamId) return res.status(400).json({ message: 'No stream assigned.' });

    // ✨ FIX: resolve class-subject set from ALL sources:
    //   (1) legacy enrolledClassSubjectIds
    //   (2) enrolledSubjectIds resolved via the stream's ClassSubjects
    //   (3) school-wide compulsory subjects resolved via the stream's ClassSubjects
    const enrollment = await Enrollment.findOne({ studentId: req.user._id }).lean();
    const csIdSet = new Set((enrollment?.enrolledClassSubjectIds || []).map(String));

    const enrolledSubjectIds = (enrollment?.enrolledSubjectIds || []).map(String);
    if (enrolledSubjectIds.length > 0) {
      const fromSubjects = await ClassSubject.find({
        schoolId: req.user.schoolId,
        classStreamId: student.streamId,
        subjectId: { $in: enrolledSubjectIds },
      }).select('_id').lean();
      fromSubjects.forEach((cs) => csIdSet.add(String(cs._id)));
    }

    const compulsory = await Subject.find({
      schoolId: req.user.schoolId,
      isCompulsory: true,
    }).select('_id').lean();
    if (compulsory.length > 0) {
      const fromCompulsory = await ClassSubject.find({
        schoolId: req.user.schoolId,
        classStreamId: student.streamId,
        subjectId: { $in: compulsory.map((s) => s._id) },
      }).select('_id').lean();
      fromCompulsory.forEach((cs) => csIdSet.add(String(cs._id)));
    }

    const csIds = Array.from(csIdSet);
    if (csIds.length === 0) {
      return res.status(200).json({ classSubjects: [], topics: [] });
    }

    const classSubjects = await ClassSubject.find({
      _id: { $in: csIds },
      schoolId: req.user.schoolId,
    }).populate('subjectId', 'name code').lean();

    // Only topics the instructor has explicitly published.
    const publishedTopics = await Topic.find({
      schoolId: req.user.schoolId,
      classSubjectId: { $in: csIds },
      isPublished: true,
    }).sort({ orderIndex: 1 }).lean();

    const topicIds = publishedTopics.map((t) => t._id);

    const [materials, assignments, submissions] = await Promise.all([
      Material.find({ topicId: { $in: topicIds } }).sort({ orderIndex: 1 }).lean(),
      Assignment.find({ topicId: { $in: topicIds }, isPublished: true }).sort({ orderIndex: 1 }).lean(),
      AssignmentSubmission.find({ studentId: req.user._id }).lean(),
    ]);
    const safeMaterials = materials.map((material) => {
      if (material.kind === 'link') return material;
      try {
        return {
          ...material,
          fileUrl: getProtectedMaterialUrl(material.fileUrl, req.user.schoolId, material.instructorId),
          fileAccessError: '',
        };
      } catch (_error) {
        return {
          ...material,
          fileUrl: '',
          fileAccessError: 'This file is unavailable. Contact your instructor.',
        };
      }
    });

    const submissionByAssignment = new Map(submissions.map((s) => [String(s.assignmentId), s]));

    const materialsByTopic = new Map();
    safeMaterials.forEach((m) => {
      const k = String(m.topicId);
      if (!materialsByTopic.has(k)) materialsByTopic.set(k, []);
      materialsByTopic.get(k).push(m);
    });

    const assignmentsByTopic = new Map();
    assignments.forEach((a) => {
      const k = String(a.topicId);
      if (!assignmentsByTopic.has(k)) assignmentsByTopic.set(k, []);
      assignmentsByTopic.get(k).push({
        ...a,
        mySubmission: submissionByAssignment.get(String(a._id)) || null,
      });
    });

    res.status(200).json({
      classSubjects: classSubjects.map((cs) => ({
        classSubjectId: cs._id,
        subjectName: cs.subjectId?.name || 'Unknown',
        subjectCode: cs.subjectId?.code || '',
        topicCount: publishedTopics.filter((t) => String(t.classSubjectId) === String(cs._id)).length,
      })),
      topics: publishedTopics.map((t) => ({
        ...t,
        materials: materialsByTopic.get(String(t._id)) || [],
        assignments: assignmentsByTopic.get(String(t._id)) || [],
      })),
    });
  } catch (error) {
    respondError(res, error, 'Failed to load materials.', '[STUDENT MATERIALS ERROR]');
  }
};

exports.getAssignment = async (req, res) => {
  try {
    const assignment = await Assignment.findOne({
      _id: req.params.id, schoolId: req.user.schoolId, isPublished: true,
    }).lean();
    if (!assignment) return res.status(404).json({ message: 'Assignment not found.' });

    await assertEnrolledInAssignment(req, assignment);

    const submission = await AssignmentSubmission.findOne({
      assignmentId: assignment._id, studentId: req.user._id,
    }).lean();

    res.status(200).json({
      assignment,
      submission: submission || null,
      isLate: assignment.dueDate ? new Date() > new Date(assignment.dueDate) : false,
    });
  } catch (error) {
    respondError(res, error, 'Failed to load assignment.', '[STUDENT ASSIGNMENT ERROR]');
  }
};

exports.submitAssignment = async (req, res) => {
  try {
    const { textAnswer = '', files = [] } = req.body || {};
    const assignment = await Assignment.findOne({
      _id: req.params.id, schoolId: req.user.schoolId, isPublished: true,
    }).lean();
    if (!assignment) return res.status(404).json({ message: 'Assignment not found.' });

    await assertEnrolledInAssignment(req, assignment);

    const hasFiles = Array.isArray(files) && files.length > 0;
    const hasText = String(textAnswer).trim().length > 0;

    if (assignment.submissionType === 'file' && !hasFiles) return res.status(400).json({ message: 'File submission required.' });
    if (assignment.submissionType === 'text' && !hasText) return res.status(400).json({ message: 'Text submission required.' });
    if (assignment.submissionType === 'either' && !hasFiles && !hasText) return res.status(400).json({ message: 'Provide text or a file.' });

    let submission = await AssignmentSubmission.findOne({
      assignmentId: assignment._id, studentId: req.user._id,
    });
    if (submission && submission.status === 'graded') {
      return res.status(400).json({ message: 'This submission is graded and cannot be modified.' });
    }

    const data = {
      schoolId: req.user.schoolId,
      assignmentId: assignment._id,
      studentId: req.user._id,
      submittedAt: new Date(),
      textAnswer: hasText ? String(textAnswer) : '',
      files: hasFiles ? files : [],
      status: 'submitted',
      score: null,
      feedback: '',
      gradedBy: null,
      gradedAt: null,
    };

    if (submission) {
      Object.assign(submission, data);
      await submission.save();
    } else {
      submission = await AssignmentSubmission.create(data);
    }

    // NEW: notify the instructor who owns this assignment
    const notifyTopic = await Topic.findOne({ _id: assignment.topicId, schoolId: req.user.schoolId }).lean();
    const submitter = await Staff.findById(req.user._id).lean();
    void notify({
      schoolId: req.user.schoolId,
      recipientIds: [assignment.instructorId],
      recipientRole: 'instructor',
      type: 'assignment_submitted',
      title: `New submission: ${assignment.title}`,
      message: `${submitter?.name || 'A student'} submitted "${assignment.title}".`,
      relatedId: assignment._id,
      classSubjectId: notifyTopic?.classSubjectId || null,
      link: 'materials',
    });

    res.status(200).json({ message: 'Submitted.', submission });
  } catch (error) {
    respondError(res, error, 'Failed to submit assignment.', '[SUBMIT ASSIGNMENT ERROR]');
  }
};