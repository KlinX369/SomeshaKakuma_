const mongoose = require('mongoose');
const Topic = require('../models/Topic');
const Material = require('../models/Material');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const ClassSubject = require('../models/ClassSubject');
const Staff = require('../models/Schema');

const getSchoolId = (req) => {
  if (!req.user.schoolId) {
    const err = new Error('No school assigned.');
    err.statusCode = 403;
    throw err;
  }
  return req.user.schoolId;
};

const respondError = (res, error, fallback, tag) => {
  const status = error?.statusCode || 500;
  if (status >= 500) console.error(tag, error);
  return res.status(status).json({
    message: error?.statusCode ? error.message : (fallback || 'Request failed.'),
  });
};

const verifyOwnership = async (req, classSubjectId) => {
  const schoolId = getSchoolId(req);
  const cs = await ClassSubject.findOne({
    _id: classSubjectId, schoolId, instructorId: req.user._id,
  }).lean();
  if (!cs) {
    const err = new Error('You do not teach this class subject.');
    err.statusCode = 403;
    throw err;
  }
  return cs;
};

// =============== TOPICS ===============

exports.listTopics = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { classSubjectId } = req.query;
    if (!classSubjectId) return res.status(400).json({ message: 'classSubjectId required.' });
    await verifyOwnership(req, classSubjectId);

    const topics = await Topic.find({
      schoolId, classSubjectId, instructorId: req.user._id,
    }).sort({ orderIndex: 1, createdAt: 1 }).lean();

    if (topics.length === 0) return res.status(200).json({ topics: [] });

    const topicIds = topics.map((t) => t._id);
    const [materials, assignments] = await Promise.all([
      Material.find({ topicId: { $in: topicIds } }).sort({ orderIndex: 1, createdAt: 1 }).lean(),
      Assignment.find({ topicId: { $in: topicIds } }).sort({ orderIndex: 1, createdAt: 1 }).lean(),
    ]);

    const pendingAgg = assignments.length
      ? await AssignmentSubmission.aggregate([
          { $match: { assignmentId: { $in: assignments.map((a) => a._id) }, status: 'submitted' } },
          { $group: { _id: '$assignmentId', count: { $sum: 1 } } },
        ])
      : [];
    const submissionCounts = new Map(pendingAgg.map((s) => [String(s._id), s.count]));

    const materialsByTopic = new Map();
    materials.forEach((m) => {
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
        pendingSubmissions: submissionCounts.get(String(a._id)) || 0,
      });
    });

    res.status(200).json({
      topics: topics.map((t) => ({
        ...t,
        materials: materialsByTopic.get(String(t._id)) || [],
        assignments: assignmentsByTopic.get(String(t._id)) || [],
      })),
    });
  } catch (error) {
    respondError(res, error, 'Failed to load topics.', '[MATERIALS LIST ERROR]');
  }
};

exports.createTopic = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { classSubjectId, title, description = '' } = req.body || {};
    if (!classSubjectId || !title) return res.status(400).json({ message: 'classSubjectId and title required.' });
    await verifyOwnership(req, classSubjectId);

    const last = await Topic.findOne({
      schoolId, classSubjectId, instructorId: req.user._id,
    }).sort({ orderIndex: -1 }).select('orderIndex').lean();

    const topic = await Topic.create({
      schoolId, classSubjectId, instructorId: req.user._id,
      title: String(title).trim(), description,
      orderIndex: (last?.orderIndex ?? -1) + 1,
      isPublished: false,
    });
    res.status(201).json({ topic });
  } catch (error) {
    respondError(res, error, 'Failed to create topic.', '[CREATE TOPIC ERROR]');
  }
};

exports.updateTopic = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const topic = await Topic.findOne({ _id: req.params.id, schoolId, instructorId: req.user._id });
    if (!topic) return res.status(404).json({ message: 'Topic not found.' });

    const { title, description, isPublished } = req.body || {};
    if (title !== undefined) topic.title = String(title).trim();
    if (description !== undefined) topic.description = description;
    if (typeof isPublished === 'boolean') topic.isPublished = isPublished;

    await topic.save();
    res.status(200).json({ topic });
  } catch (error) {
    respondError(res, error, 'Failed to update topic.', '[UPDATE TOPIC ERROR]');
  }
};

exports.deleteTopic = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const topic = await Topic.findOne({ _id: req.params.id, schoolId, instructorId: req.user._id });
    if (!topic) return res.status(404).json({ message: 'Topic not found.' });

    const assignments = await Assignment.find({ topicId: topic._id }).select('_id').lean();
    const assignmentIds = assignments.map((a) => a._id);

    await Promise.all([
      Material.deleteMany({ topicId: topic._id }),
      Assignment.deleteMany({ topicId: topic._id }),
      AssignmentSubmission.deleteMany({ assignmentId: { $in: assignmentIds } }),
      Topic.deleteOne({ _id: topic._id }),
    ]);
    res.status(200).json({ message: 'Topic deleted.' });
  } catch (error) {
    respondError(res, error, 'Failed to delete topic.', '[DELETE TOPIC ERROR]');
  }
};

exports.reorderTopic = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { direction } = req.body || {};
    if (!['up', 'down'].includes(direction)) return res.status(400).json({ message: 'direction must be "up" or "down".' });

    const topic = await Topic.findOne({ _id: req.params.id, schoolId, instructorId: req.user._id }).lean();
    if (!topic) return res.status(404).json({ message: 'Topic not found.' });

    const siblings = await Topic.find({
      schoolId, classSubjectId: topic.classSubjectId, instructorId: req.user._id,
    }).sort({ orderIndex: 1, createdAt: 1 }).lean();

    const idx = siblings.findIndex((t) => String(t._id) === String(topic._id));
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= siblings.length) return res.status(200).json({ message: 'Already at edge.' });

    const a = siblings[idx], b = siblings[swapIdx];
    const temp = a.orderIndex;
    await Promise.all([
      Topic.updateOne({ _id: a._id }, { orderIndex: b.orderIndex }),
      Topic.updateOne({ _id: b._id }, { orderIndex: temp }),
    ]);
    res.status(200).json({ message: 'Reordered.' });
  } catch (error) {
    respondError(res, error, 'Failed to reorder topic.', '[REORDER TOPIC ERROR]');
  }
};

// =============== MATERIALS ===============

exports.createMaterial = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const {
      topicId, kind, title, description = '',
      fileUrl, externalUrl, fileName, fileSize, mimeType, thumbnailUrl,
    } = req.body || {};
    if (!topicId || !kind || !title) return res.status(400).json({ message: 'topicId, kind, title required.' });
    if (!['video', 'image', 'document', 'link'].includes(kind)) return res.status(400).json({ message: 'Invalid kind.' });

    const topic = await Topic.findOne({ _id: topicId, schoolId, instructorId: req.user._id });
    if (!topic) return res.status(404).json({ message: 'Topic not found.' });

    if (kind === 'link' && !externalUrl) return res.status(400).json({ message: 'externalUrl required for link.' });
    if (kind !== 'link' && !fileUrl) return res.status(400).json({ message: 'fileUrl required.' });

    const last = await Material.findOne({ topicId: topic._id }).sort({ orderIndex: -1 }).select('orderIndex').lean();

    const material = await Material.create({
      schoolId, topicId: topic._id, instructorId: req.user._id,
      kind, title: String(title).trim(), description,
      fileUrl: fileUrl || '', externalUrl: externalUrl || '',
      fileName: fileName || '', fileSize: fileSize || 0,
      mimeType: mimeType || '', thumbnailUrl: thumbnailUrl || '',
      orderIndex: (last?.orderIndex ?? -1) + 1,
    });
    res.status(201).json({ material });
  } catch (error) {
    respondError(res, error, 'Failed to create material.', '[CREATE MATERIAL ERROR]');
  }
};

exports.updateMaterial = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const m = await Material.findOne({ _id: req.params.id, schoolId, instructorId: req.user._id });
    if (!m) return res.status(404).json({ message: 'Material not found.' });
    const { title, description, externalUrl, fileUrl, fileName, fileSize, mimeType, thumbnailUrl } = req.body || {};
    if (title !== undefined) m.title = String(title).trim();
    if (description !== undefined) m.description = description;
    if (externalUrl !== undefined) m.externalUrl = externalUrl;
    if (fileUrl !== undefined) m.fileUrl = fileUrl;
    if (fileName !== undefined) m.fileName = fileName;
    if (fileSize !== undefined) m.fileSize = fileSize;
    if (mimeType !== undefined) m.mimeType = mimeType;
    if (thumbnailUrl !== undefined) m.thumbnailUrl = thumbnailUrl;
    await m.save();
    res.status(200).json({ material: m });
  } catch (error) {
    respondError(res, error, 'Failed to update material.', '[UPDATE MATERIAL ERROR]');
  }
};

exports.deleteMaterial = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const m = await Material.findOne({ _id: req.params.id, schoolId, instructorId: req.user._id });
    if (!m) return res.status(404).json({ message: 'Material not found.' });
    await Material.deleteOne({ _id: m._id });
    res.status(200).json({ message: 'Material deleted.' });
  } catch (error) {
    respondError(res, error, 'Failed to delete material.', '[DELETE MATERIAL ERROR]');
  }
};

exports.reorderMaterial = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { direction } = req.body || {};
    if (!['up', 'down'].includes(direction)) return res.status(400).json({ message: 'direction must be "up" or "down".' });

    const m = await Material.findOne({ _id: req.params.id, schoolId, instructorId: req.user._id }).lean();
    if (!m) return res.status(404).json({ message: 'Material not found.' });

    const siblings = await Material.find({ topicId: m.topicId }).sort({ orderIndex: 1 }).lean();
    const idx = siblings.findIndex((x) => String(x._id) === String(m._id));
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= siblings.length) return res.status(200).json({ message: 'Already at edge.' });

    const a = siblings[idx], b = siblings[swapIdx];
    await Promise.all([
      Material.updateOne({ _id: a._id }, { orderIndex: b.orderIndex }),
      Material.updateOne({ _id: b._id }, { orderIndex: a.orderIndex }),
    ]);
    res.status(200).json({ message: 'Reordered.' });
  } catch (error) {
    respondError(res, error, 'Failed to reorder material.', '[REORDER MATERIAL ERROR]');
  }
};

// =============== ASSIGNMENTS ===============

exports.createAssignment = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const {
      topicId, title, instructions = '', attachments = [],
      dueDate, maxScore = 100, submissionType = 'either', isPublished = true,
    } = req.body || {};
    if (!topicId || !title) return res.status(400).json({ message: 'topicId and title required.' });

    const topic = await Topic.findOne({ _id: topicId, schoolId, instructorId: req.user._id });
    if (!topic) return res.status(404).json({ message: 'Topic not found.' });

    const last = await Assignment.findOne({ topicId: topic._id }).sort({ orderIndex: -1 }).select('orderIndex').lean();

    const assignment = await Assignment.create({
      schoolId, topicId: topic._id, instructorId: req.user._id,
      title: String(title).trim(), instructions,
      attachments: Array.isArray(attachments) ? attachments : [],
      dueDate: dueDate ? new Date(dueDate) : null,
      maxScore: Number(maxScore) || 0,
      submissionType: ['file', 'text', 'either'].includes(submissionType) ? submissionType : 'either',
      isPublished: Boolean(isPublished),
      orderIndex: (last?.orderIndex ?? -1) + 1,
    });
    res.status(201).json({ assignment });
  } catch (error) {
    respondError(res, error, 'Failed to create assignment.', '[CREATE ASSIGNMENT ERROR]');
  }
};

exports.updateAssignment = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const a = await Assignment.findOne({ _id: req.params.id, schoolId, instructorId: req.user._id });
    if (!a) return res.status(404).json({ message: 'Assignment not found.' });
    const { title, instructions, attachments, dueDate, maxScore, submissionType, isPublished } = req.body || {};
    if (title !== undefined) a.title = String(title).trim();
    if (instructions !== undefined) a.instructions = instructions;
    if (Array.isArray(attachments)) a.attachments = attachments;
    if (dueDate !== undefined) a.dueDate = dueDate ? new Date(dueDate) : null;
    if (maxScore !== undefined) a.maxScore = Number(maxScore) || 0;
    if (submissionType !== undefined && ['file', 'text', 'either'].includes(submissionType)) a.submissionType = submissionType;
    if (typeof isPublished === 'boolean') a.isPublished = isPublished;
    await a.save();
    res.status(200).json({ assignment: a });
  } catch (error) {
    respondError(res, error, 'Failed to update assignment.', '[UPDATE ASSIGNMENT ERROR]');
  }
};

exports.deleteAssignment = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const a = await Assignment.findOne({ _id: req.params.id, schoolId, instructorId: req.user._id });
    if (!a) return res.status(404).json({ message: 'Assignment not found.' });
    await Promise.all([
      AssignmentSubmission.deleteMany({ assignmentId: a._id }),
      Assignment.deleteOne({ _id: a._id }),
    ]);
    res.status(200).json({ message: 'Assignment deleted.' });
  } catch (error) {
    respondError(res, error, 'Failed to delete assignment.', '[DELETE ASSIGNMENT ERROR]');
  }
};

exports.reorderAssignment = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { direction } = req.body || {};
    if (!['up', 'down'].includes(direction)) return res.status(400).json({ message: 'direction must be "up" or "down".' });

    const a = await Assignment.findOne({ _id: req.params.id, schoolId, instructorId: req.user._id }).lean();
    if (!a) return res.status(404).json({ message: 'Assignment not found.' });

    const siblings = await Assignment.find({ topicId: a.topicId }).sort({ orderIndex: 1 }).lean();
    const idx = siblings.findIndex((x) => String(x._id) === String(a._id));
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= siblings.length) return res.status(200).json({ message: 'Already at edge.' });

    const cur = siblings[idx], sib = siblings[swapIdx];
    await Promise.all([
      Assignment.updateOne({ _id: cur._id }, { orderIndex: sib.orderIndex }),
      Assignment.updateOne({ _id: sib._id }, { orderIndex: cur.orderIndex }),
    ]);
    res.status(200).json({ message: 'Reordered.' });
  } catch (error) {
    respondError(res, error, 'Failed to reorder assignment.', '[REORDER ASSIGNMENT ERROR]');
  }
};

// =============== SUBMISSIONS & GRADING ===============

exports.listSubmissions = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const assignment = await Assignment.findOne({ _id: req.params.id, schoolId, instructorId: req.user._id }).lean();
    if (!assignment) return res.status(404).json({ message: 'Assignment not found.' });

    const topic = await Topic.findById(assignment.topicId).lean();
    const cs = topic ? await ClassSubject.findOne({ _id: topic.classSubjectId, schoolId }).lean() : null;

    let roster = [];
    if (cs?.classStreamId) {
      roster = await Staff.find({
        schoolId, role: 'student', streamId: cs.classStreamId,
      }).select('_id name email studentId').sort({ studentId: 1 }).lean();
    }

    const submissions = await AssignmentSubmission.find({ assignmentId: assignment._id })
      .populate('gradedBy', 'name')
      .lean();
    const submissionByStudent = new Map(submissions.map((s) => [String(s.studentId), s]));

    const mergedRoster = roster.map((student) => ({
      student: {
        _id: student._id,
        name: student.name,
        email: student.email,
        admissionNumber: student.studentId,
      },
      submission: submissionByStudent.get(String(student._id)) || null,
    }));

    res.status(200).json({
      assignment: {
        _id: assignment._id,
        title: assignment.title,
        dueDate: assignment.dueDate,
        maxScore: assignment.maxScore,
        submissionType: assignment.submissionType,
        attachments: assignment.attachments || [],
        instructions: assignment.instructions || '',
      },
      roster: mergedRoster,
      summary: {
        total: roster.length,
        submitted: submissions.length,
        graded: submissions.filter((s) => s.status === 'graded').length,
      },
    });
  } catch (error) {
    respondError(res, error, 'Failed to load submissions.', '[LIST SUBMISSIONS ERROR]');
  }
};

exports.gradeSubmission = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { score, feedback = '', status = 'graded' } = req.body || {};

    const submission = await AssignmentSubmission.findOne({ _id: req.params.id, schoolId });
    if (!submission) return res.status(404).json({ message: 'Submission not found.' });

    const assignment = await Assignment.findOne({
      _id: submission.assignmentId, schoolId, instructorId: req.user._id,
    }).lean();
    if (!assignment) return res.status(403).json({ message: 'You do not own this assignment.' });

    if (score !== null && score !== undefined) {
      const n = Number(score);
      if (Number.isNaN(n) || n < 0 || n > assignment.maxScore) {
        return res.status(400).json({ message: `Score must be between 0 and ${assignment.maxScore}.` });
      }
      submission.score = n;
    }
    submission.feedback = feedback;
    if (['graded', 'returned'].includes(status)) submission.status = status;
    submission.gradedBy = req.user._id;
    submission.gradedAt = new Date();

    await submission.save();
    res.status(200).json({ submission });
  } catch (error) {
    respondError(res, error, 'Failed to grade submission.', '[GRADE SUBMISSION ERROR]');
  }
};