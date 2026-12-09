const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Topic = require('../models/Topic');
const Material = require('../models/Material');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const ClassSubject = require('../models/ClassSubject');
const Staff = require('../models/Schema');
const MaterialChunk = require('../models/MaterialChunk');
const {
  indexMaterial,
  getLocalMaterialPath,
  getProtectedMaterialUrl,
  generateAutoLessonOutline,
} = require('../services/courseRagService');
const { types } = require('../middleware/courseMaterialUpload');
const { getStudentClassSubjectIds } = require('../services/classSubjectAccess');

exports.uploadMaterialFile = async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'Select a course file to upload.' });
  const cleanup = () => fs.promises.unlink(req.file.path).catch(() => {});
  try {
    const schoolId = getSchoolId(req);
    const extension = path.extname(req.file.originalname || '').toLowerCase();
    const type = types[extension];
    if (!type || type.mime !== req.file.mimetype) {
      await cleanup();
      return res.status(400).json({ message: 'The file type is not supported.' });
    }
    const descriptor = await fs.promises.open(req.file.path, 'r');
    let header;
    try {
      const buffer = Buffer.alloc(Math.min(req.file.size, 16));
      const { bytesRead } = await descriptor.read(buffer, 0, buffer.length, 0);
      header = buffer.subarray(0, bytesRead);
    } finally {
      await descriptor.close();
    }
    let valid = true;
    if (type.mime === 'application/pdf') valid = header.subarray(0, 5).toString() === '%PDF-';
    if (type.mime === 'image/png') valid = header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    if (type.mime === 'image/jpeg') valid = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    if (type.mime === 'image/webp') valid = header.subarray(0, 4).toString() === 'RIFF' && header.subarray(8, 12).toString() === 'WEBP';
    if (type.mime === 'video/mp4') valid = header.subarray(4, 8).toString() === 'ftyp';
    if (type.mime === 'video/webm') valid = header.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    if (type.mime === 'text/plain' || type.mime === 'text/markdown') valid = !header.includes(0);
    if (!valid) {
      await cleanup();
      return res.status(400).json({ message: 'The uploaded file does not match its declared file type.' });
    }

    const schoolDirectory = path.join(__dirname, '..', 'uploads', 'materials', String(schoolId), String(req.user._id));
    await fs.promises.mkdir(schoolDirectory, { recursive: true });
    const fileName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${type.extension}`;
    const destination = path.join(schoolDirectory, fileName);
    await fs.promises.rename(req.file.path, destination);
    const relativeUrl = `/uploads/materials/${encodeURIComponent(String(schoolId))}/${encodeURIComponent(String(req.user._id))}/${encodeURIComponent(fileName)}`;
    return res.status(201).json({
      url: relativeUrl,
      relativeUrl,
      fileName,
      originalName: path.basename(req.file.originalname || 'course-material').slice(0, 255),
      mimeType: type.mime,
      fileSize: req.file.size,
    });
  } catch (error) {
    await cleanup();
    console.error('[COURSE MATERIAL UPLOAD ERROR]', error.message);
    return res.status(error.statusCode || 500).json({ message: error.message || 'Course upload failed.' });
  }
};

exports.downloadMaterialFile = async (req, res) => {
  try {
    let segments;
    try {
      segments = String(req.path || '').split('/').filter(Boolean).map(decodeURIComponent);
    } catch (_error) {
      return res.status(404).json({ message: 'Course file not found.' });
    }
    if (segments.length !== 2 && segments.length !== 3) return res.status(404).json({ message: 'Course file not found.' });
    const [schoolId, pathInstructorId, fileName] = segments;
    if (
      String(req.user.schoolId || '') !== schoolId
      || !mongoose.isValidObjectId(schoolId)
      || (pathInstructorId && !mongoose.isValidObjectId(pathInstructorId))
      || path.basename(fileName) !== fileName
    ) {
      return res.status(404).json({ message: 'Course file not found.' });
    }

    const suffix = `/uploads/materials/${schoolId}/${pathInstructorId ? `${pathInstructorId}/` : ''}${fileName}`;
    const escapedSuffix = suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const materials = await Material.find({
      schoolId,
      ...(pathInstructorId ? { instructorId: pathInstructorId } : {}),
      fileUrl: { $regex: `${escapedSuffix}$` },
    }).select('topicId instructorId fileUrl').lean();
    if (!materials.length) return res.status(404).json({ message: 'Course file not found.' });

    let material = null;
    if (['instructor', 'tutor'].includes(req.user.role)) {
      material = materials.find((item) => String(item.instructorId) === String(req.user._id)) || null;
    } else if (req.user.role === 'student') {
      const classSubjectIds = await getStudentClassSubjectIds(req.user);
      if (classSubjectIds.length) {
        const topics = await Topic.find({
          _id: { $in: materials.map((candidate) => candidate.topicId) },
          schoolId,
          isPublished: true,
          classSubjectId: { $in: classSubjectIds },
        }).select('_id').lean();
        const accessibleTopicIds = new Set(topics.map((topic) => String(topic._id)));
        material = materials.find((candidate) => accessibleTopicIds.has(String(candidate.topicId))) || null;
      }
    } else if (['sch-admin', 'system-admin', 'academic'].includes(req.user.role)) {
      material = materials[0];
    } else {
      return res.status(403).json({ message: 'Your role cannot access course files.' });
    }
    if (!material) return res.status(404).json({ message: 'Course file not found.' });

    const filePath = getLocalMaterialPath(material.fileUrl, schoolId, material.instructorId, true);
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) return res.status(404).json({ message: 'Course file not found.' });
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, no-store');
    return res.sendFile(filePath, {
      headers: { 'Content-Disposition': 'inline' },
    });
  } catch (error) {
    if (error.code === 'ENOENT') return res.status(404).json({ message: 'Course file not found.' });
    respondError(res, error, 'Failed to load course file.', '[COURSE FILE DOWNLOAD ERROR]');
  }
};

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
    const safeMaterials = materials.map((material) => {
      if (material.kind === 'link') return material;
      try {
        return {
          ...material,
          fileUrl: material.fileUrl ? getProtectedMaterialUrl(material.fileUrl, schoolId, material.instructorId) : '',
          fileAccessError: '',
        };
      } catch (_error) {
        return {
          ...material,
          fileUrl: '',
          fileAccessError: 'This file is unavailable. Replace it with a new course upload.',
        };
      }
    });

    const pendingAgg = assignments.length
      ? await AssignmentSubmission.aggregate([
          { $match: { assignmentId: { $in: assignments.map((a) => a._id) }, status: 'submitted' } },
          { $group: { _id: '$assignmentId', count: { $sum: 1 } } },
        ])
      : [];
    const submissionCounts = new Map(pendingAgg.map((s) => [String(s._id), s.count]));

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
    const {
      classSubjectId, title, description = '', kind = 'subtopic',
      parentTopicId = null, learningObjective = '',
    } = req.body || {};
    if (!classSubjectId || !title) return res.status(400).json({ message: 'classSubjectId and title required.' });
    await verifyOwnership(req, classSubjectId);
    if (!['chapter', 'subtopic'].includes(kind)) return res.status(400).json({ message: 'Invalid topic kind.' });
    if (kind === 'chapter' && parentTopicId) return res.status(400).json({ message: 'A chapter cannot have a parent chapter.' });

    let parentTopic = null;
    if (parentTopicId) {
      parentTopic = await Topic.findOne({
        _id: parentTopicId,
        schoolId,
        classSubjectId,
        instructorId: req.user._id,
        kind: 'chapter',
      }).lean();
      if (!parentTopic) return res.status(400).json({ message: 'The parent chapter was not found.' });
    }

    const last = await Topic.findOne({
      schoolId, classSubjectId, instructorId: req.user._id,
      ...(parentTopicId ? { parentTopicId } : kind === 'chapter' ? { parentTopicId: null } : {}),
    }).sort({ orderIndex: -1 }).select('orderIndex').lean();

    const topic = await Topic.create({
      schoolId, classSubjectId, instructorId: req.user._id,
      title: String(title).trim(), description,
      kind,
      parentTopicId: parentTopic?._id || null,
      learningObjective: String(learningObjective || '').trim(),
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

    const { title, description, isPublished, learningObjective } = req.body || {};
    if (title !== undefined) topic.title = String(title).trim();
    if (description !== undefined) topic.description = description;
    if (learningObjective !== undefined) topic.learningObjective = String(learningObjective).trim();
    if (typeof isPublished === 'boolean') topic.isPublished = isPublished;

    await topic.save();
    res.status(200).json({ topic });
  } catch (error) {
    respondError(res, error, 'Failed to update topic.', '[UPDATE TOPIC ERROR]');
  }
};

exports.previewAutoLessons = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { classSubjectId, fileUrl } = req.body || {};
    if (!classSubjectId || !fileUrl) {
      return res.status(400).json({ message: 'classSubjectId and fileUrl are required.' });
    }
    await verifyOwnership(req, classSubjectId);
    const outline = await generateAutoLessonOutline(fileUrl, schoolId, req.user._id);
    return res.status(200).json({
      outline,
      message: 'Review the generated chapters and subtopics before saving.',
    });
  } catch (error) {
    return respondError(res, error, 'Failed to generate the AutoLessons outline.', '[AUTOLESSONS PREVIEW ERROR]');
  }
};

exports.applyAutoLessons = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { classSubjectId, chapters = [], publish = false } = req.body || {};
    if (!classSubjectId) return res.status(400).json({ message: 'classSubjectId is required.' });
    if (!Array.isArray(chapters) || !chapters.length) {
      return res.status(400).json({ message: 'At least one reviewed chapter is required.' });
    }
    await verifyOwnership(req, classSubjectId);

    const existingCount = await Topic.countDocuments({
      schoolId,
      classSubjectId,
      instructorId: req.user._id,
    });
    const created = [];
    for (let chapterIndex = 0; chapterIndex < chapters.length && chapterIndex < 100; chapterIndex += 1) {
      const chapterDraft = chapters[chapterIndex] || {};
      const chapterTitle = String(chapterDraft.title || '').trim().slice(0, 120);
      if (!chapterTitle) continue;
      const chapter = await Topic.create({
        schoolId,
        classSubjectId,
        instructorId: req.user._id,
        title: chapterTitle,
        description: String(chapterDraft.description || '').trim().slice(0, 1000),
        kind: 'chapter',
        parentTopicId: null,
        orderIndex: existingCount + chapterIndex,
        isPublished: false,
      });

      const subtopics = Array.isArray(chapterDraft.subtopics) ? chapterDraft.subtopics.slice(0, 100) : [];
      const createdSubtopics = [];
      for (let subtopicIndex = 0; subtopicIndex < subtopics.length; subtopicIndex += 1) {
        const subtopicDraft = subtopics[subtopicIndex] || {};
        const subtopicTitle = String(subtopicDraft.title || '').trim().slice(0, 120);
        if (!subtopicTitle) continue;
        const subtopic = await Topic.create({
          schoolId,
          classSubjectId,
          instructorId: req.user._id,
          title: subtopicTitle,
          description: String(subtopicDraft.description || '').trim().slice(0, 1000),
          learningObjective: String(subtopicDraft.learningObjective || '').trim().slice(0, 1000),
          kind: 'subtopic',
          parentTopicId: chapter._id,
          orderIndex: subtopicIndex,
          isPublished: false,
        });
        createdSubtopics.push(subtopic);
      }

      if (publish) {
        await Topic.updateMany(
          { _id: { $in: [chapter._id, ...createdSubtopics.map((item) => item._id)] }, schoolId, instructorId: req.user._id },
          { $set: { isPublished: true } }
        );
      }
      created.push({ chapter, subtopics: createdSubtopics });
    }
    if (!created.length) return res.status(400).json({ message: 'No valid chapters were provided.' });
    return res.status(201).json({
      message: `${created.length} chapter${created.length === 1 ? '' : 's'} saved with subtopics.`,
      created,
    });
  } catch (error) {
    return respondError(res, error, 'Failed to save the AutoLessons outline.', '[AUTOLESSONS APPLY ERROR]');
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
      fileUrl, textContent, externalUrl, fileName, fileSize, mimeType, thumbnailUrl, discussionEnabled = false,
    } = req.body || {};
    if (!topicId || !kind || !title) return res.status(400).json({ message: 'topicId, kind, title required.' });
    if (!['video', 'image', 'document', 'link'].includes(kind)) return res.status(400).json({ message: 'Invalid kind.' });

    const onlineText = kind === 'document' && !fileUrl && typeof textContent === 'string';
    if (onlineText && (!textContent.trim() || textContent.length > 60000)) {
      return res.status(400).json({ message: 'Online documents must contain between 1 and 60,000 characters.' });
    }
    if (kind === 'link' && !externalUrl) return res.status(400).json({ message: 'externalUrl required for link.' });
    if (kind !== 'link' && !fileUrl && !onlineText) return res.status(400).json({ message: 'Upload a course file or enter online document content.' });

    const topic = await Topic.findOne({ _id: topicId, schoolId, instructorId: req.user._id });
    if (!topic) return res.status(404).json({ message: 'Topic not found.' });

    if (kind !== 'link' && fileUrl) {
      const filePath = getLocalMaterialPath(fileUrl, schoolId, req.user._id);
      const stat = await fs.promises.stat(filePath);
      if (!stat.isFile()) return res.status(400).json({ message: 'Upload a valid course file before creating material.' });
    }
    const storedFileUrl = kind === 'link' || onlineText
      ? ''
      : new URL(String(fileUrl), process.env.BACKEND_URL || 'http://localhost:5000').pathname;

    const last = await Material.findOne({ topicId: topic._id }).sort({ orderIndex: -1 }).select('orderIndex').lean();

    const material = await Material.create({
      schoolId, topicId: topic._id, instructorId: req.user._id,
      kind, title: String(title).trim(), description,
      fileUrl: storedFileUrl, textContent: onlineText ? textContent.trim() : '',
      externalUrl: externalUrl || '',
      fileName: onlineText ? 'Online document' : fileName || '', fileSize: fileSize || 0,
      mimeType: onlineText ? 'text/plain' : mimeType || '', thumbnailUrl: thumbnailUrl || '',
      discussionEnabled: Boolean(discussionEnabled),
      orderIndex: (last?.orderIndex ?? -1) + 1,
    });
    let responseMaterial = material;
    if (material.kind !== 'link') {
      try {
        await indexMaterial(material._id, schoolId, req.user._id);
      } catch (indexError) {
        console.error('[MATERIAL INDEX ERROR]', indexError.message);
      }
      responseMaterial = await Material.findById(material._id) || material;
    }
    res.status(201).json({ material: responseMaterial });
  } catch (error) {
    respondError(res, error, 'Failed to create material.', '[CREATE MATERIAL ERROR]');
  }
};

exports.updateMaterial = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const m = await Material.findOne({ _id: req.params.id, schoolId, instructorId: req.user._id });
    if (!m) return res.status(404).json({ message: 'Material not found.' });
    const {
      title, description, externalUrl, fileUrl, fileName, fileSize, mimeType,
      thumbnailUrl, discussionEnabled,
    } = req.body || {};
    let shouldReindex = false;
    if (title !== undefined) m.title = String(title).trim();
    if (description !== undefined) m.description = description;
    if (externalUrl !== undefined) m.externalUrl = externalUrl;
    if (fileUrl !== undefined) {
      const filePath = getLocalMaterialPath(fileUrl, schoolId, req.user._id, fileUrl === m.fileUrl);
      const stat = await fs.promises.stat(filePath);
      if (!stat.isFile()) return res.status(400).json({ message: 'Upload a valid course file before updating material.' });
      const storedFileUrl = new URL(String(fileUrl), process.env.BACKEND_URL || 'http://localhost:5000').pathname;
      shouldReindex = shouldReindex || m.fileUrl !== storedFileUrl;
      m.fileUrl = storedFileUrl;
    }
    if (fileName !== undefined) m.fileName = fileName;
    if (fileSize !== undefined) m.fileSize = fileSize;
    if (mimeType !== undefined) {
      shouldReindex = shouldReindex || m.mimeType !== mimeType;
      m.mimeType = mimeType;
    }
    if (thumbnailUrl !== undefined) m.thumbnailUrl = thumbnailUrl;
    if (typeof discussionEnabled === 'boolean') m.discussionEnabled = discussionEnabled;
    await m.save();
    if (shouldReindex && m.kind !== 'link') {
      try {
        await indexMaterial(m._id, schoolId, req.user._id);
      } catch (indexError) {
        console.error('[MATERIAL REINDEX ERROR]', indexError.message);
      }
      return res.status(200).json({ material: await Material.findById(m._id) });
    }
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
    await MaterialChunk.deleteMany({ schoolId, materialId: m._id });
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

exports.reindexMaterial = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const material = await indexMaterial(req.params.id, schoolId, req.user._id);
    return res.status(material.ragStatus === 'ready' ? 200 : 422).json({
      material: {
        _id: material._id,
        ragStatus: material.ragStatus,
        ragError: material.ragError,
        ragIndexedAt: material.ragIndexedAt,
      },
    });
  } catch (error) {
    return res.status(error.statusCode || 503).json({
      message: error.message || 'Course material indexing failed.',
    });
  }
};

// =============== ASSIGNMENTS ===============

exports.createAssignment = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const {
      topicId, title, instructions = '', attachments = [],
      dueDate, maxScore = 100, submissionType = 'either', isPublished = true,
      discussionEnabled = false,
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
      discussionEnabled: Boolean(discussionEnabled),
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
    const {
      title, instructions, attachments, dueDate, maxScore, submissionType,
      isPublished, discussionEnabled,
    } = req.body || {};
    if (title !== undefined) a.title = String(title).trim();
    if (instructions !== undefined) a.instructions = instructions;
    if (Array.isArray(attachments)) a.attachments = attachments;
    if (dueDate !== undefined) a.dueDate = dueDate ? new Date(dueDate) : null;
    if (maxScore !== undefined) a.maxScore = Number(maxScore) || 0;
    if (submissionType !== undefined && ['file', 'text', 'either'].includes(submissionType)) a.submissionType = submissionType;
    if (typeof isPublished === 'boolean') a.isPublished = isPublished;
    if (typeof discussionEnabled === 'boolean') a.discussionEnabled = discussionEnabled;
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