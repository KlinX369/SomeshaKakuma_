const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const Topic = require('../models/Topic');
const Material = require('../models/Material');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const ClassSubject = require('../models/ClassSubject');
const Staff = require('../models/Schema');
const Enrollment = require('../models/Enrollment');
const Subject = require('../models/Subject');          // ✨ FIX: needed for compulsory union
const LearningProgress = require('../models/LearningProgress');
const { UPLOAD_ROOT } = require('../middleware/upload');
const { getStudentClassSubjectIds } = require('../services/classSubjectAccess');
const { notify } = require('./notificationController');
const { getProtectedMaterialUrl } = require('../services/courseRagService');
const {
  gradeObjectiveAnswers,
  normalizeStudentAnswers,
  sanitizeAssignmentForStudent,
} = require('../services/assignmentQuestions');

const respondError = (res, error, fallback, tag) => {
  const status = error?.statusCode || 500;
  if (status >= 500) console.error(tag, error);
  return res.status(status).json({ message: error?.statusCode ? error.message : (fallback || 'Request failed.') });
};

const escapedRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function validateSubmissionFiles(req, files) {
  const schoolId = String(req.user.schoolId || '');
  const studentId = String(req.user._id || '');
  const prefix = `/uploads/assignment_submit/${schoolId}/${studentId}/`;
  const allowedTypes = new Set([
    'application/pdf',
    'application/msword',
    'application/vnd.ms-word',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg',
    'image/png',
  ]);
  if (files.length > 5) {
    const error = new Error('You can attach up to five files.');
    error.statusCode = 400;
    throw error;
  }

  const validated = [];
  for (const file of files) {
    const fileUrl = String(file?.fileUrl || '');
    const fileName = String(file?.fileName || '').trim();
    const fileSize = Number(file?.fileSize);
    const mimeType = String(file?.mimeType || '');
    const filename = fileUrl.startsWith(prefix) ? fileUrl.slice(prefix.length) : '';
    if (
      !/^[a-zA-Z0-9._-]{1,180}$/.test(filename)
      || path.basename(filename) !== filename
      || !fileName
      || fileName.length > 200
      || !Number.isInteger(fileSize)
      || fileSize < 0
      || fileSize > 5 * 1024 * 1024
      || !allowedTypes.has(mimeType)
    ) {
      const error = new Error('One or more attached files are invalid or do not belong to your account.');
      error.statusCode = 400;
      throw error;
    }

    const filePath = path.resolve(UPLOAD_ROOT, 'assignment_submit', schoolId, studentId, filename);
    const expectedDirectory = path.resolve(UPLOAD_ROOT, 'assignment_submit', schoolId, studentId);
    if (!filePath.startsWith(`${expectedDirectory}${path.sep}`)) {
      const error = new Error('One or more attached files are invalid.');
      error.statusCode = 400;
      throw error;
    }
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile() || stat.size !== fileSize) {
      const error = new Error('One or more attached files are unavailable.');
      error.statusCode = 400;
      throw error;
    }
    validated.push({ fileUrl, fileName, fileSize, mimeType });
  }
  return validated;
}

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

    const [materials, assignments, submissions, progress] = await Promise.all([
      Material.find({ schoolId: req.user.schoolId, topicId: { $in: topicIds } }).sort({ orderIndex: 1 }).lean(),
      Assignment.find({ schoolId: req.user.schoolId, topicId: { $in: topicIds }, isPublished: true }).sort({ orderIndex: 1 }).lean(),
      AssignmentSubmission.find({ schoolId: req.user.schoolId, studentId: req.user._id }).lean(),
      LearningProgress.find({ studentId: req.user._id, schoolId: req.user.schoolId }).lean(),
    ]);
    const safeMaterials = materials.map((material) => {
      if (material.kind === 'link') return material;
      try {
        return {
          ...material,
          fileUrl: material.fileUrl ? getProtectedMaterialUrl(material.fileUrl, req.user.schoolId, material.instructorId) : '',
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
    const progressByTopic = new Map();
    progress.forEach((item) => {
      const key = String(item.topicId);
      if (!progressByTopic.has(key)) progressByTopic.set(key, []);
      progressByTopic.get(key).push(item);
    });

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
        ...sanitizeAssignmentForStudent(a),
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
        progress: progressByTopic.get(String(t._id)) || [],
      })),
    });
  } catch (error) {
    respondError(res, error, 'Failed to load materials.', '[STUDENT MATERIALS ERROR]');
  }
};

exports.updateLearningProgress = async (req, res) => {
  try {
    const {
      topicId, materialId = null, resourceType,
      resourceKey = '', percent = 0, completed = false, positionSeconds = 0,
    } = req.body || {};
    if (!topicId || !resourceType || !resourceKey) {
      return res.status(400).json({ message: 'topicId, resourceType, and resourceKey are required.' });
    }
    if (!['document', 'image', 'video', 'link', 'summary', 'flashcards', 'transcript', 'assignment', 'chapter'].includes(resourceType)) {
      return res.status(400).json({ message: 'Invalid resourceType.' });
    }
    if (!mongoose.Types.ObjectId.isValid(topicId)) {
      return res.status(400).json({ message: 'Invalid topicId.' });
    }
    if (materialId && !mongoose.Types.ObjectId.isValid(materialId)) {
      return res.status(400).json({ message: 'Invalid materialId.' });
    }

    const topic = await Topic.findOne({
      _id: topicId,
      schoolId: req.user.schoolId,
      isPublished: true,
    }).lean();
    if (!topic) return res.status(404).json({ message: 'Published topic not found.' });
    const classSubjectIds = await getStudentClassSubjectIds(req.user);
    if (!classSubjectIds.includes(String(topic.classSubjectId))) {
      return res.status(403).json({ message: 'You are not enrolled in this subject.' });
    }

    if (materialId) {
      const material = await Material.findOne({
        _id: materialId,
        schoolId: req.user.schoolId,
        topicId: topic._id,
      }).lean();
      if (!material) return res.status(404).json({ message: 'Course material not found.' });
    }

    const boundedPercent = Math.min(100, Math.max(0, Number(percent) || 0));
    const progress = await LearningProgress.findOneAndUpdate(
      {
        studentId: req.user._id,
        topicId: topic._id,
        resourceType,
        resourceKey: String(resourceKey).slice(0, 256),
      },
      {
        $set: {
          schoolId: req.user.schoolId,
          classSubjectId: topic.classSubjectId,
          materialId: materialId || null,
          percent: boundedPercent,
          completed: Boolean(completed) || boundedPercent >= 100,
          positionSeconds: Math.max(0, Number(positionSeconds) || 0),
          lastActivityAt: new Date(),
        },
      },
      { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
    ).lean();

    return res.status(200).json({ progress });
  } catch (error) {
    return respondError(res, error, 'Failed to save learning progress.', '[LEARNING PROGRESS ERROR]');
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
      assignment: sanitizeAssignmentForStudent(assignment),
      submission: submission || null,
      isLate: assignment.dueDate ? new Date() > new Date(assignment.dueDate) : false,
    });
  } catch (error) {
    respondError(res, error, 'Failed to load assignment.', '[STUDENT ASSIGNMENT ERROR]');
  }
};

exports.submitAssignment = async (req, res) => {
  try {
    const {
      textAnswer = '',
      files = [],
      answers: rawAnswers,
    } = req.body || {};
    const assignment = await Assignment.findOne({
      _id: req.params.id, schoolId: req.user.schoolId, isPublished: true,
    }).lean();
    if (!assignment) return res.status(404).json({ message: 'Assignment not found.' });

    await assertEnrolledInAssignment(req, assignment);

    if (!Array.isArray(files)) return res.status(400).json({ message: 'Files must be provided as a list.' });
    const normalizedAnswers = rawAnswers === undefined
      ? []
      : normalizeStudentAnswers(assignment.questions || [], rawAnswers);
    const hasFiles = Array.isArray(files) && files.length > 0;
    const hasText = String(textAnswer).trim().length > 0;
    const hasAnswers = normalizedAnswers.length > 0;

    let validatedFiles = [];
    if (hasFiles) {
      try {
        validatedFiles = await validateSubmissionFiles(req, files);
      } catch (error) {
        return res.status(error.statusCode || 400).json({ message: error.message || 'Invalid assignment files.' });
      }
    }

    if (assignment.submissionType === 'file' && !hasFiles) return res.status(400).json({ message: 'File submission required.' });
    if (assignment.submissionType === 'text' && !hasText && !hasAnswers) return res.status(400).json({ message: 'Provide an answer for this assignment.' });
    if (assignment.submissionType === 'either' && !hasFiles && !hasText && !hasAnswers) return res.status(400).json({ message: 'Provide answers, text, or a file.' });

    let submission = await AssignmentSubmission.findOne({
      assignmentId: assignment._id, studentId: req.user._id,
    });
    if (submission && submission.status === 'graded') {
      return res.status(400).json({ message: 'This submission is graded and cannot be modified.' });
    }

    const automaticGrade = rawAnswers === undefined
      ? null
      : gradeObjectiveAnswers(assignment.questions || [], normalizedAnswers);
    const gradedAt = automaticGrade ? new Date() : null;
    const data = {
      schoolId: req.user.schoolId,
      assignmentId: assignment._id,
      studentId: req.user._id,
      submittedAt: new Date(),
      textAnswer: hasText ? String(textAnswer) : '',
      files: validatedFiles,
      answers: normalizedAnswers,
      status: automaticGrade ? 'graded' : 'submitted',
      score: automaticGrade ? automaticGrade.score : null,
      feedback: automaticGrade ? 'Automatically graded.' : '',
      gradedBy: null,
      gradedAt,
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

    res.status(200).json({
      message: automaticGrade ? 'Submitted and automatically graded.' : 'Submitted.',
      submission,
    });
  } catch (error) {
    respondError(res, error, 'Failed to submit assignment.', '[SUBMIT ASSIGNMENT ERROR]');
  }
};

exports.downloadAssignmentFile = async (req, res) => {
  try {
    const { schoolId, studentId: pathStudentId, fileName } = req.params;
    const currentSchoolId = String(req.user.schoolId || '');
    if (
      !mongoose.isValidObjectId(schoolId)
      || schoolId !== currentSchoolId
      || (pathStudentId && !mongoose.isValidObjectId(pathStudentId))
      || !/^[a-zA-Z0-9._-]{1,180}$/.test(fileName)
      || path.basename(fileName) !== fileName
    ) {
      return res.status(404).json({ message: 'Assignment file not found.' });
    }

    const suffix = `/uploads/assignment_submit/${schoolId}/${pathStudentId ? `${pathStudentId}/` : ''}${fileName}`;
    const submissions = await AssignmentSubmission.find({
      schoolId,
      'files.fileUrl': { $regex: `${escapedRegex(suffix)}$` },
    }).select('assignmentId studentId files').lean();
    const matchingSubmissions = submissions.filter((submission) => (
      (!pathStudentId || String(submission.studentId) === pathStudentId)
      && (submission.files || []).some((file) => String(file.fileUrl || '').endsWith(suffix))
    ));
    if (!matchingSubmissions.length) {
      return res.status(404).json({ message: 'Assignment file not found.' });
    }

    const assignments = await Assignment.find({
      _id: { $in: matchingSubmissions.map((submission) => submission.assignmentId) },
      schoolId,
    }).select('_id instructorId').lean();
    const assignmentById = new Map(assignments.map((assignment) => [String(assignment._id), assignment]));
    const authorizedSubmission = matchingSubmissions.find((submission) => {
      const assignment = assignmentById.get(String(submission.assignmentId));
      if (!assignment) return false;
      if (req.user.role === 'student') {
        return String(submission.studentId) === String(req.user._id)
          && (!pathStudentId || pathStudentId === String(req.user._id));
      }
      if (['instructor', 'tutor'].includes(req.user.role)) {
        return String(assignment.instructorId) === String(req.user._id);
      }
      return ['sch-admin', 'academic'].includes(req.user.role);
    });
    if (!authorizedSubmission) {
      return res.status(404).json({ message: 'Assignment file not found.' });
    }

    const filePath = path.resolve(
      UPLOAD_ROOT,
      'assignment_submit',
      schoolId,
      ...(pathStudentId ? [pathStudentId] : []),
      fileName
    );
    const expectedDirectory = path.resolve(
      UPLOAD_ROOT,
      'assignment_submit',
      schoolId,
      ...(pathStudentId ? [pathStudentId] : [])
    );
    if (!filePath.startsWith(`${expectedDirectory}${path.sep}`)) {
      return res.status(404).json({ message: 'Assignment file not found.' });
    }
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) return res.status(404).json({ message: 'Assignment file not found.' });
    const savedFile = authorizedSubmission.files.find((file) => String(file.fileUrl || '').endsWith(suffix));
    const downloadName = String(savedFile?.fileName || fileName)
      .replace(/[^a-zA-Z0-9._ -]/g, '_')
      .slice(0, 180);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    return res.sendFile(filePath, {
      headers: {
        'Content-Disposition': `attachment; filename="${downloadName}"`,
        'Content-Type': 'application/octet-stream',
      },
    });
  } catch (error) {
    if (error.code === 'ENOENT') return res.status(404).json({ message: 'Assignment file not found.' });
    respondError(res, error, 'Failed to download assignment file.', '[ASSIGNMENT FILE DOWNLOAD ERROR]');
  }
};