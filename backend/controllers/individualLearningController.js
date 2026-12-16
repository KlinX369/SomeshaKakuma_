const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const PlatformCourse = require('../models/PlatformCourse');
const PlatformCourseLesson = require('../models/PlatformCourseLesson');
const PlatformCourseAssignment = require('../models/PlatformCourseAssignment');
const PlatformCourseEnrollment = require('../models/PlatformCourseEnrollment');
const PlatformCourseAssignmentSubmission = require('../models/PlatformCourseAssignmentSubmission');
const PlatformCoursePayment = require('../models/PlatformCoursePayment');
const PlatformCourseCertificate = require('../models/PlatformCourseCertificate');
const PlatformCertificateTemplate = require('../models/PlatformCertificateTemplate');
const Staff = require('../models/Schema');
const { initiateCourseCertificateStkPush, isDarajaConfigured } = require('./mpesaController');
const {
  storeCourseFile,
  resolveCourseFilePath,
  deleteCourseFile,
} = require('../services/platformCourseFiles');
const { sendCourseFile } = require('../services/courseFileResponse');
const {
  createCourseLessonMediaToken,
  verifyCourseLessonMediaToken,
} = require('../services/courseLessonMediaAccess');
const {
  decryptCode,
  getCourseProgress,
  getCourseProgressMany,
  refreshEnrollmentCompletion,
  verifyCourseCertificate,
  verificationUrl,
} = require('../services/platformCourseCertificateService');
const { HASH_PATTERN } = require('../services/documentVerificationService');
const {
  answerMatchesLesson,
  createLessonCompletionCheck,
} = require('../services/platformCourseCompletionChecks');
const { gradeSubmission: gradeCourseSubmission } = require('../services/platformCourseAutoGrader');
const { recordGradeEvent } = require('../services/platformCourseGradeHistory');
const {
  awardAssignmentXp,
  awardLessonXp,
  getChapter,
  getCourseLeaderboard,
  getCourseUnits,
  recordCourseHeartbeat,
  recordCourseVisit,
} = require('../services/platformCourseLearningService');
const {
  askPlatformCourseQuestion,
  askIndividualLearnerQuestion,
} = require('../services/platformCourseAssistantService');
const { UPLOAD_ROOT, hasValidFileSignature } = require('../middleware/upload');

const COURSE_THUMBNAIL_ROOT = path.join(UPLOAD_ROOT, 'platform-course-thumbnails');

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
const validId = (id) => mongoose.isValidObjectId(id);
const respondError = (res, error, fallback, tag) => {
  const status = error?.statusCode || 500;
  if (status >= 500) console.error(tag, error);
  return res.status(status).json({ message: error?.statusCode ? error.message : fallback });
};

function cleanText(value, maxLength) {
  return String(value || '').trim().slice(0, maxLength);
}

async function removeCourseThumbnail(filePath) {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('[PLATFORM COURSE THUMBNAIL CLEANUP ERROR]', error);
  }
}

async function uploadedCourseThumbnailUrl(req, file) {
  const expectedDirectory = path.resolve(COURSE_THUMBNAIL_ROOT);
  if (path.resolve(path.dirname(file.path)) !== expectedDirectory) {
    const error = new Error('The course thumbnail upload location is invalid.');
    error.statusCode = 400;
    throw error;
  }
  if (!await hasValidFileSignature(file.path, file.mimetype)) {
    const error = new Error('The uploaded file is not a valid PNG, JPEG, or WebP image.');
    error.statusCode = 400;
    throw error;
  }
  return `${req.protocol}://${req.get('host')}/uploads/platform-course-thumbnails/${encodeURIComponent(file.filename)}`;
}

function localCourseThumbnailPath(value, req) {
  try {
    const url = new URL(value);
    if (url.origin !== `${req.protocol}://${req.get('host')}`) return null;
    const prefix = '/uploads/platform-course-thumbnails/';
    if (!url.pathname.startsWith(prefix)) return null;
    const filename = decodeURIComponent(url.pathname.slice(prefix.length));
    if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return null;
    const filePath = path.resolve(COURSE_THUMBNAIL_ROOT, filename);
    return path.dirname(filePath) === path.resolve(COURSE_THUMBNAIL_ROOT) ? filePath : null;
  } catch (_error) {
    return null;
  }
}

function validHttpsUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' && !['localhost', '127.0.0.1', '::1'].includes(url.hostname);
  } catch (_error) {
    return false;
  }
}

function normalizePhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (/^0[17]\d{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^254[17]\d{8}$/.test(digits)) return digits;
  return '';
}

function positiveOrder(value, label, fallback = 0) {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 10000) {
    const error = new Error(`${label} must be a whole number from 0 to 10,000.`);
    error.statusCode = 400;
    throw error;
  }
  return parsed;
}

function chapterFields(body, current = {}) {
  const chapterTitle = body.chapterTitle === undefined
    ? (current.chapterTitle || 'Course introduction')
    : cleanText(body.chapterTitle, 120);
  const subtopicTitle = body.subtopicTitle === undefined
    ? (current.subtopicTitle || '')
    : cleanText(body.subtopicTitle, 120);
  if (!chapterTitle) {
    const error = new Error('Chapter title is required.');
    error.statusCode = 400;
    throw error;
  }
  return {
    chapterTitle,
    chapterOrderIndex: positiveOrder(body.chapterOrderIndex, 'Chapter order', current.chapterOrderIndex || 0),
    subtopicTitle,
  };
}

function courseView(course, enrollment = null, progress = null) {
  return {
    id: String(course._id),
    code: course.code,
    title: course.title,
    description: course.description,
    thumbnailUrl: course.thumbnailUrl || '',
    category: course.category,
    level: course.level,
    certificateFee: course.certificateFee,
    status: course.status,
    enrollmentId: enrollment ? String(enrollment._id) : null,
    progressPercent: progress?.percent || 0,
    completionEligible: Boolean(progress?.eligible),
    lessonCount: progress?.lessons.length || 0,
    assignmentCount: progress?.assignments.length || 0,
  };
}

async function findPublishedCourse(courseId) {
  if (!validId(courseId)) return null;
  return PlatformCourse.findOne({ _id: courseId, status: 'published' });
}

async function findAccessibleLessonFile(courseId, lessonId, user) {
  const course = await findPublishedCourse(courseId);
  if (!course || !validId(lessonId)) return null;

  if (user.role !== 'system-admin') {
    const progress = await getCourseProgress(course._id, user._id);
    if (!progress) return null;
    const requestedLesson = progress.lessons.find((item) => String(item._id) === String(lessonId));
    const unit = requestedLesson && getCourseUnits(progress).find((item) => item.id === getChapter(requestedLesson).key);
    if (!requestedLesson || unit?.locked) return null;
  }

  const lesson = await PlatformCourseLesson.findOne({
    _id: lessonId,
    courseId: course._id,
    isPublished: true,
  }).select('+filePath +storageProvider +storageKey');
  return lesson ? { course, lesson } : null;
}

async function findEnrolledProgress(courseId, learnerId) {
  const progress = await getCourseProgress(courseId, learnerId);
  if (!progress) {
    const error = new Error('Enroll in this course before accessing its materials.');
    error.statusCode = 403;
    throw error;
  }
  await refreshEnrollmentCompletion(progress);
  return progress;
}

async function validateCourseFields(body, current = {}, thumbnailWasUploaded = false) {
  const title = body.title === undefined ? current.title : cleanText(body.title, 200);
  const description = body.description === undefined ? current.description : cleanText(body.description, 5000);
  if (body.thumbnailUrl !== undefined && typeof body.thumbnailUrl !== 'string') {
    const error = new Error('Course thumbnail URL must be a string.');
    error.statusCode = 400;
    throw error;
  }
  const rawThumbnailUrl = body.thumbnailUrl === undefined
    ? (current.thumbnailUrl || '')
    : body.thumbnailUrl.trim();
  if (rawThumbnailUrl.length > 2048) {
    const error = new Error('Course thumbnail URL must be 2,048 characters or fewer.');
    error.statusCode = 400;
    throw error;
  }
  const thumbnailUrl = rawThumbnailUrl;
  if (thumbnailUrl && !validHttpsUrl(thumbnailUrl) && !thumbnailWasUploaded) {
    const error = new Error('Course thumbnail must be a valid HTTPS image URL.');
    error.statusCode = 400;
    throw error;
  }
  const category = body.category === undefined ? current.category : cleanText(body.category, 120);
  const level = body.level === undefined ? current.level : cleanText(body.level, 80);
  const fee = body.certificateFee === undefined ? current.certificateFee : Number(body.certificateFee);
  if (!title) {
    const error = new Error('Course title is required.');
    error.statusCode = 400;
    throw error;
  }
  if (!Number.isSafeInteger(fee) || fee < 1 || fee > 150000) {
    const error = new Error('Set a certificate fee between KES 1 and KES 150,000.');
    error.statusCode = 400;
    throw error;
  }
  if (body.status !== undefined && !['draft', 'published', 'archived'].includes(body.status)) {
    const error = new Error('Choose draft, published, or archived status.');
    error.statusCode = 400;
    throw error;
  }
  return { title, description, thumbnailUrl, category, level, certificateFee: fee };
}

exports.listAdminCourses = async (_req, res) => {
  try {
    const courses = await PlatformCourse.find().sort({ updatedAt: -1 }).lean();
    const rows = await Promise.all(courses.map(async (course) => {
      const [lessons, assignments, enrollmentCount] = await Promise.all([
        PlatformCourseLesson.find({ courseId: course._id }).sort({ chapterOrderIndex: 1, orderIndex: 1 }).lean(),
        PlatformCourseAssignment.find({ courseId: course._id })
          .select('+answerKey')
          .sort({ chapterOrderIndex: 1, orderIndex: 1 })
          .lean(),
        PlatformCourseEnrollment.countDocuments({ courseId: course._id }),
      ]);
      return {
        ...course,
        lessons,
        assignments,
        lessonCount: lessons.length,
        assignmentCount: assignments.length,
        enrollmentCount,
      };
    }));
    return res.json({ courses: rows });
  } catch (error) {
    return respondError(res, error, 'Unable to load platform courses.', '[PLATFORM COURSE LIST ERROR]');
  }
};

exports.createCourse = async (req, res) => {
  let uploadedPath = req.file?.path;
  try {
    const body = req.file
      ? { ...(req.body || {}), thumbnailUrl: await uploadedCourseThumbnailUrl(req, req.file) }
      : (req.body || {});
    const fields = await validateCourseFields(body, {}, Boolean(req.file));
    const course = await PlatformCourse.create({
      ...fields,
      code: crypto.randomBytes(4).toString('hex').toUpperCase(),
      createdBy: req.user._id,
    });
    return res.status(201).json({ course });
  } catch (error) {
    await removeCourseThumbnail(uploadedPath);
    return respondError(res, error, 'Unable to create the course.', '[PLATFORM COURSE CREATE ERROR]');
  }
};

exports.updateCourse = async (req, res) => {
  let uploadedPath = req.file?.path;
  try {
    if (!validId(req.params.courseId)) return res.status(404).json({ message: 'Course not found.' });
    const course = await PlatformCourse.findById(req.params.courseId);
    if (!course) return res.status(404).json({ message: 'Course not found.' });
    const previousThumbnailUrl = course.thumbnailUrl || '';
    const body = req.file
      ? { ...(req.body || {}), thumbnailUrl: await uploadedCourseThumbnailUrl(req, req.file) }
      : (req.body || {});
    const fields = await validateCourseFields(body, course, Boolean(req.file));
    const nextStatus = req.body.status || course.status;
    if (nextStatus === 'published' && course.status !== 'published') {
      const lessons = await PlatformCourseLesson.find({ courseId: course._id, isPublished: true })
        .select('+completionAnswerHash')
        .lean();
      if (!lessons.length) {
        const error = new Error('Add at least one published lesson before publishing this course.');
        error.statusCode = 409;
        throw error;
      }
      if (lessons.some((lesson) => !lesson.completionQuestion || !lesson.completionAnswerHash)) {
        const error = new Error('Add a completion question and answer to every lesson before publishing this course.');
        error.statusCode = 409;
        throw error;
      }
    }
    Object.assign(course, fields, {
      status: nextStatus,
      publishedAt: nextStatus === 'published' ? (course.publishedAt || new Date()) : course.publishedAt,
    });
    await course.save();
    const previousThumbnailPath = localCourseThumbnailPath(previousThumbnailUrl, req);
    if (
      fields.thumbnailUrl !== previousThumbnailUrl
      && previousThumbnailPath
      && previousThumbnailPath !== path.resolve(uploadedPath || '')
    ) {
      await removeCourseThumbnail(previousThumbnailPath);
    }
    uploadedPath = null;
    return res.json({ course });
  } catch (error) {
    await removeCourseThumbnail(uploadedPath);
    return respondError(res, error, 'Unable to update the course.', '[PLATFORM COURSE UPDATE ERROR]');
  }
};

exports.createLesson = async (req, res) => {
  let storedFile;
  try {
    const course = await PlatformCourse.findById(req.params.courseId);
    if (!course) {
      const error = new Error('Course not found.');
      error.statusCode = 404;
      throw error;
    }
    const title = cleanText(req.body?.title, 200);
    const description = cleanText(req.body?.description, 2000);
    let kind = String(req.body?.kind || '').trim();
    let content = {};
    if (!title) {
      const error = new Error('Lesson title is required.');
      error.statusCode = 400;
      throw error;
    }
    const completionCheck = createLessonCompletionCheck(
      req.body?.completionQuestion,
      req.body?.completionAnswer
    );

    if (req.file) {
      if (!['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(req.file.mimetype) &&
          !req.file.mimetype.startsWith('video/')) {
        await fs.promises.unlink(req.file.path).catch(() => {});
        const error = new Error('Upload a PDF, image, or video file for a file-based lesson.');
        error.statusCode = 400;
        throw error;
      }
      storedFile = await storeCourseFile(req.file, course._id);
      if (storedFile.mimeType === 'application/pdf') kind = 'pdf';
      else if (storedFile.mimeType.startsWith('image/')) kind = 'image';
      else if (storedFile.mimeType.startsWith('video/')) kind = 'video';
      else {
        const error = new Error('Upload a PDF, image, or video file for a file-based lesson.');
        error.statusCode = 400;
        throw error;
      }
      content = storedFile;
    } else if (kind === 'link') {
      const externalUrl = String(req.body?.externalUrl || '').trim();
      if (!validHttpsUrl(externalUrl)) return res.status(400).json({ message: 'Provide a valid HTTPS lesson link.' });
      content = { externalUrl };
    } else if (kind === 'text') {
      const textContent = String(req.body?.textContent || '').trim();
      if (!textContent || textContent.length > 50000) return res.status(400).json({ message: 'Text lessons must contain 1 to 50,000 characters.' });
      content = { textContent };
    } else {
      return res.status(400).json({ message: 'Upload a PDF, image, or video, or choose text or HTTPS link content.' });
    }

    const lesson = await PlatformCourseLesson.create({
      courseId: course._id,
      title,
      description,
      kind,
      ...content,
      ...completionCheck,
      ...chapterFields(req.body || {}),
      orderIndex: positiveOrder(req.body?.orderIndex, 'Lesson order'),
    });
    const safeLesson = lesson.toObject();
    delete safeLesson.filePath;
    delete safeLesson.storageProvider;
    delete safeLesson.storageKey;
    delete safeLesson.completionAnswerHash;
    delete safeLesson.completionAnswerSalt;
    return res.status(201).json({ lesson: safeLesson });
  } catch (error) {
    if (req.file?.path && !storedFile) {
      await fs.promises.unlink(req.file.path).catch((cleanupError) => {
        if (cleanupError.code !== 'ENOENT') console.error('[PLATFORM COURSE STAGING CLEANUP ERROR]', cleanupError);
      });
    }
    if (storedFile) {
      await deleteCourseFile(storedFile, req.params.courseId).catch((cleanupError) => {
        if (cleanupError.code !== 'ENOENT') console.error('[PLATFORM COURSE FILE CLEANUP ERROR]', cleanupError);
      });
    }
    return respondError(res, error, 'Unable to create course lesson.', '[PLATFORM COURSE LESSON CREATE ERROR]');
  }
};

exports.updateLesson = async (req, res) => {
  try {
    const hasQuestion = req.body?.completionQuestion !== undefined;
    const hasAnswer = req.body?.completionAnswer !== undefined;
    if (hasQuestion !== hasAnswer) {
      return res.status(400).json({ message: 'Provide both a lesson completion question and answer.' });
    }
    if (hasQuestion) {
      const completionCheck = createLessonCompletionCheck(
        req.body.completionQuestion,
        req.body.completionAnswer
      );
      const session = await mongoose.startSession();
      let safeLesson;
      try {
        await session.withTransaction(async () => {
          const lesson = await PlatformCourseLesson.findOne({
            _id: req.params.lessonId,
            courseId: req.params.courseId,
          }).session(session);
          if (!lesson) {
            const error = new Error('Course lesson not found.');
            error.statusCode = 404;
            throw error;
          }
          Object.assign(lesson, completionCheck);
          await lesson.save({ session });
          await PlatformCourseEnrollment.updateMany(
            { courseId: lesson.courseId, completedLessonIds: lesson._id },
            { $pull: { completedLessonIds: lesson._id } },
            { session }
          );
          safeLesson = lesson.toObject();
          delete safeLesson.filePath;
          delete safeLesson.completionAnswerHash;
          delete safeLesson.completionAnswerSalt;
        });
      } finally {
        await session.endSession();
      }
      return res.json({ lesson: safeLesson });
    }

    const lesson = await PlatformCourseLesson.findOne({
      _id: req.params.lessonId,
      courseId: req.params.courseId,
    });
    if (!lesson) return res.status(404).json({ message: 'Course lesson not found.' });
    if (req.body?.title !== undefined) {
      const title = cleanText(req.body.title, 200);
      if (!title) return res.status(400).json({ message: 'Lesson title cannot be empty.' });
      lesson.title = title;
    }
    if (req.body?.description !== undefined) lesson.description = cleanText(req.body.description, 2000);
    if (req.body?.chapterTitle !== undefined || req.body?.chapterOrderIndex !== undefined ||
        req.body?.subtopicTitle !== undefined) {
      Object.assign(lesson, chapterFields(req.body || {}, lesson));
    }
    if (req.body?.orderIndex !== undefined) {
      lesson.orderIndex = positiveOrder(req.body.orderIndex, 'Lesson order');
    }
    if (req.body?.isPublished !== undefined) lesson.isPublished = req.body.isPublished === true || req.body.isPublished === 'true';
    await lesson.save();
    return res.json({ lesson });
  } catch (error) {
    return respondError(res, error, 'Unable to update course lesson.', '[PLATFORM COURSE LESSON UPDATE ERROR]');
  }
};

exports.deleteLesson = async (req, res) => {
  try {
    const lesson = await PlatformCourseLesson.findOneAndDelete({
      _id: req.params.lessonId,
      courseId: req.params.courseId,
    }).select('+filePath +storageProvider +storageKey');
    if (!lesson) return res.status(404).json({ message: 'Course lesson not found.' });
    await deleteCourseFile(lesson, lesson.courseId).catch((error) => {
      console.error('[PLATFORM COURSE FILE DELETE ERROR]', error);
    });
    return res.json({ message: 'Course lesson deleted.' });
  } catch (error) {
    return respondError(res, error, 'Unable to delete course lesson.', '[PLATFORM COURSE LESSON DELETE ERROR]');
  }
};

exports.createAssignment = async (req, res) => {
  try {
    const course = await PlatformCourse.findById(req.params.courseId).select('_id');
    if (!course) return res.status(404).json({ message: 'Course not found.' });
    const title = cleanText(req.body?.title, 200);
    const maxScore = Number(req.body?.maxScore);
    const passMark = Number(req.body?.passMark);
    if (!title || !Number.isSafeInteger(maxScore) || maxScore < 1 || maxScore > 100000 ||
        !Number.isSafeInteger(passMark) || passMark < 0 || passMark > maxScore) {
      return res.status(400).json({ message: 'Provide a title, a positive maximum score, and a passing score from zero to the maximum.' });
    }
    const assignment = await PlatformCourseAssignment.create({
      courseId: course._id,
      title,
      instructions: cleanText(req.body?.instructions, 10000),
      gradingCriteria: cleanText(req.body?.gradingCriteria, 5000),
      answerKey: cleanText(req.body?.answerKey, 10000),
      ...chapterFields(req.body || {}),
      isRequired: req.body?.isRequired !== false && req.body?.isRequired !== 'false',
      isPublished: req.body?.isPublished !== false && req.body?.isPublished !== 'false',
      maxScore,
      passMark,
      orderIndex: positiveOrder(req.body?.orderIndex, 'Task order'),
    });
    return res.status(201).json({ assignment });
  } catch (error) {
    return respondError(res, error, 'Unable to create assignment.', '[PLATFORM COURSE ASSIGNMENT CREATE ERROR]');
  }
};

exports.updateAssignment = async (req, res) => {
  try {
    const assignment = await PlatformCourseAssignment.findOne({
      _id: req.params.assignmentId,
      courseId: req.params.courseId,
    }).select('+answerKey');
    if (!assignment) return res.status(404).json({ message: 'Course assignment not found.' });
    const maxScore = req.body?.maxScore === undefined ? assignment.maxScore : Number(req.body.maxScore);
    const passMark = req.body?.passMark === undefined ? assignment.passMark : Number(req.body.passMark);
    if (!Number.isSafeInteger(maxScore) || maxScore < 1 || maxScore > 100000 ||
        !Number.isSafeInteger(passMark) || passMark < 0 || passMark > maxScore) {
      return res.status(400).json({ message: 'Passing score must be an integer from zero to the maximum score.' });
    }
    const gradeAboveMaximum = await PlatformCourseAssignmentSubmission.exists({
      assignmentId: assignment._id,
      status: 'graded',
      score: mongoose.trusted({ $gt: maxScore }),
    });
    if (gradeAboveMaximum) {
      return res.status(409).json({ message: 'Maximum score cannot be lower than an existing learner grade.' });
    }
    if (req.body?.title !== undefined) assignment.title = cleanText(req.body.title, 200);
    if (req.body?.instructions !== undefined) assignment.instructions = cleanText(req.body.instructions, 10000);
    if (req.body?.gradingCriteria !== undefined) assignment.gradingCriteria = cleanText(req.body.gradingCriteria, 5000);
    if (req.body?.answerKey !== undefined) assignment.answerKey = cleanText(req.body.answerKey, 10000);
    if (req.body?.chapterTitle !== undefined || req.body?.chapterOrderIndex !== undefined ||
        req.body?.subtopicTitle !== undefined) {
      Object.assign(assignment, chapterFields(req.body || {}, assignment));
    }
    if (req.body?.isRequired !== undefined) assignment.isRequired = req.body.isRequired === true || req.body.isRequired === 'true';
    if (req.body?.isPublished !== undefined) assignment.isPublished = req.body.isPublished === true || req.body.isPublished === 'true';
    assignment.maxScore = maxScore;
    assignment.passMark = passMark;
    if (req.body?.orderIndex !== undefined) assignment.orderIndex = positiveOrder(req.body.orderIndex, 'Task order');
    await assignment.save();
    return res.json({ assignment });
  } catch (error) {
    return respondError(res, error, 'Unable to update assignment.', '[PLATFORM COURSE ASSIGNMENT UPDATE ERROR]');
  }
};

exports.deleteAssignment = async (req, res) => {
  try {
    const assignment = await PlatformCourseAssignment.findOneAndDelete({
      _id: req.params.assignmentId,
      courseId: req.params.courseId,
    });
    if (!assignment) return res.status(404).json({ message: 'Course assignment not found.' });
    await PlatformCourseAssignmentSubmission.deleteMany({ assignmentId: assignment._id });
    return res.json({ message: 'Course assignment deleted.' });
  } catch (error) {
    return respondError(res, error, 'Unable to delete assignment.', '[PLATFORM COURSE ASSIGNMENT DELETE ERROR]');
  }
};

exports.listSubmissions = async (req, res) => {
  try {
    const filter = req.query.courseId && validId(req.query.courseId)
      ? { courseId: req.query.courseId }
      : {};
    const withDetails = (query) => query
      .populate('courseId', 'title code')
      .populate('assignmentId', 'title maxScore passMark isRequired gradingCriteria chapterTitle chapterOrderIndex subtopicTitle')
      .populate('learnerId', 'name email')
      .lean();
    const [needsReview, graded] = await Promise.all([
      withDetails(PlatformCourseAssignmentSubmission.find({
        ...filter,
        status: mongoose.trusted({ $in: ['submitted', 'review'] }),
      }).sort({ submittedAt: 1 }).limit(500)),
      withDetails(PlatformCourseAssignmentSubmission.find({
        ...filter,
        status: 'graded',
      }).sort({ submittedAt: -1 }).limit(500)),
    ]);
    return res.json({ submissions: [...needsReview, ...graded] });
  } catch (error) {
    return respondError(res, error, 'Unable to load course submissions.', '[PLATFORM COURSE SUBMISSION LIST ERROR]');
  }
};

exports.gradeSubmission = async (req, res) => {
  try {
    const score = Number(req.body?.score);
    const feedback = cleanText(req.body?.feedback, 5000);
    const submission = await PlatformCourseAssignmentSubmission.findById(req.params.submissionId);
    if (!submission) return res.status(404).json({ message: 'Submission not found.' });
    const assignment = await PlatformCourseAssignment.findOne({
      _id: submission.assignmentId,
      courseId: submission.courseId,
    });
    if (!assignment) return res.status(404).json({ message: 'Assignment not found.' });
    if (!Number.isSafeInteger(score) || score < 0 || score > assignment.maxScore) {
      return res.status(400).json({ message: `Enter a whole-number score from 0 to ${assignment.maxScore}.` });
    }
    submission.score = score;
    submission.feedback = feedback;
    submission.status = 'graded';
    submission.gradingMethod = 'manual';
    submission.gradingModel = '';
    submission.gradingChunkCount = 0;
    submission.reviewedBy = req.user._id;
    submission.reviewedAt = new Date();
    await submission.save();
    await recordGradeEvent({
      courseId: submission.courseId,
      learnerId: submission.learnerId,
      assignment,
      score,
      gradedAt: submission.reviewedAt,
    });
    await awardAssignmentXp(submission.courseId, submission.learnerId, assignment, submission);
    const progress = await getCourseProgress(submission.courseId, submission.learnerId);
    if (progress) await refreshEnrollmentCompletion(progress);
    return res.json({
      submission,
      passed: score >= assignment.passMark,
      passMark: assignment.passMark,
    });
  } catch (error) {
    return respondError(res, error, 'Unable to grade this submission.', '[PLATFORM COURSE SUBMISSION GRADE ERROR]');
  }
};

exports.getCertificateTemplate = async (_req, res) => {
  try {
    const template = await PlatformCertificateTemplate.findOneAndUpdate(
      { key: 'default' },
      { $setOnInsert: { key: 'default' } },
      { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
    ).lean();
    return res.json({ template });
  } catch (error) {
    return respondError(res, error, 'Unable to load certificate template.', '[CERTIFICATE TEMPLATE LOAD ERROR]');
  }
};

exports.updateCertificateTemplate = async (req, res) => {
  try {
    const logoUrl = String(req.body?.logoUrl || '').trim();
    if (logoUrl && !validHttpsUrl(logoUrl)) return res.status(400).json({ message: 'Certificate logo must be an HTTPS image URL.' });
    const primaryColor = String(req.body?.primaryColor || '#174d37');
    const accentColor = String(req.body?.accentColor || '#c79a43');
    if (!/^#[0-9a-fA-F]{6}$/.test(primaryColor) || !/^#[0-9a-fA-F]{6}$/.test(accentColor)) {
      return res.status(400).json({ message: 'Template colors must be six-digit hexadecimal colors.' });
    }
    const template = await PlatformCertificateTemplate.findOneAndUpdate(
      { key: 'default' },
      {
        $set: {
          titleText: cleanText(req.body?.titleText, 160) || 'Certificate of Completion',
          bodyText: cleanText(req.body?.bodyText, 1000),
          issuerName: cleanText(req.body?.issuerName, 160) || 'SomeshaKakuma',
          logoUrl,
          primaryColor,
          accentColor,
          updatedBy: req.user._id,
        },
      },
      { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true }
    ).lean();
    return res.json({ template });
  } catch (error) {
    return respondError(res, error, 'Unable to save certificate template.', '[CERTIFICATE TEMPLATE UPDATE ERROR]');
  }
};

exports.listLearnerGrades = async (req, res) => {
  try {
    const enrollments = await PlatformCourseEnrollment.find({ learnerId: req.user._id })
      .select('courseId')
      .lean();
    if (!enrollments.length) return res.json({ courses: [] });

    const courseIds = enrollments.map((enrollment) => enrollment.courseId);
    const courses = await PlatformCourse.find({
      _id: mongoose.trusted({ $in: courseIds }),
      status: 'published',
    })
      .select('title description thumbnailUrl category level')
      .sort({ title: 1 })
      .lean();
    const progressByCourse = await getCourseProgressMany(courses, req.user._id);
    const gradebooks = courses.map((course) => {
      const progress = progressByCourse.get(String(course._id));
      if (!progress) return null;
      const units = getCourseUnits(progress);
      const unitsByKey = new Map(units.map((unit) => [unit.id, unit]));
      return {
        id: String(course._id),
        title: course.title,
        description: course.description,
        thumbnailUrl: course.thumbnailUrl || '',
        category: course.category,
        level: course.level,
        progressPercent: progress.percent,
        units: units.map((unit) => ({
          id: unit.id,
          title: unit.title,
          orderIndex: unit.orderIndex,
          completed: unit.completed,
          locked: unit.locked,
          progressPercent: unit.progressPercent,
        })),
        assignments: progress.assignments.map((assignment) => {
          const chapter = getChapter(assignment);
          const unit = unitsByKey.get(chapter.key);
          const locked = Boolean(unit?.locked);
          const submission = progress.submissionsByAssignment.get(String(assignment._id));
          return {
            id: String(assignment._id),
            title: assignment.title,
            isRequired: assignment.isRequired,
            maxScore: assignment.maxScore,
            passMark: assignment.passMark,
            orderIndex: assignment.orderIndex,
            chapterKey: chapter.key,
            subtopicTitle: assignment.subtopicTitle || '',
            unitLocked: locked,
            submission: submission && !locked ? {
              status: submission.status,
              score: submission.score,
              feedback: submission.feedback,
              reviewedAt: submission.reviewedAt,
              gradingMethod: submission.gradingMethod,
              passed: submission.status === 'graded'
                && Number(submission.score) >= assignment.passMark,
            } : null,
          };
        }),
      };
    }).filter(Boolean);

    return res.json({ courses: gradebooks });
  } catch (error) {
    return respondError(res, error, 'Unable to load your grades.', '[INDIVIDUAL GRADES ERROR]');
  }
};

exports.listCourses = async (req, res) => {
  try {
    const courses = await PlatformCourse.find({ status: 'published' }).sort({ category: 1, title: 1 }).lean();
    const progressByCourse = await getCourseProgressMany(courses, req.user._id);
    const views = courses.map((course) => {
      const progress = progressByCourse.get(String(course._id)) || null;
      const enrollment = progress?.enrollment || null;
      return courseView(course, enrollment, progress);
    });
    return res.json({ courses: views });
  } catch (error) {
    return respondError(res, error, 'Unable to load available courses.', '[INDIVIDUAL COURSE CATALOG ERROR]');
  }
};

exports.enroll = async (req, res) => {
  try {
    const course = await findPublishedCourse(req.params.courseId);
    if (!course) return res.status(404).json({ message: 'Published course not found.' });
    const enrollment = await PlatformCourseEnrollment.findOneAndUpdate(
      { courseId: course._id, learnerId: req.user._id },
      { $setOnInsert: { courseId: course._id, learnerId: req.user._id, enrolledAt: new Date() } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );
    return res.status(201).json({ enrollment });
  } catch (error) {
    if (error.code === 11000) {
      const enrollment = await PlatformCourseEnrollment.findOne({ courseId: req.params.courseId, learnerId: req.user._id });
      if (enrollment) return res.status(200).json({ enrollment });
    }
    return respondError(res, error, 'Unable to enroll in this course.', '[INDIVIDUAL COURSE ENROLL ERROR]');
  }
};

exports.recordCourseVisit = async (req, res) => {
  try {
    const course = await findPublishedCourse(req.params.courseId);
    if (!course) return res.status(404).json({ message: 'Published course not found.' });
    const enrollment = await PlatformCourseEnrollment.exists({
      courseId: course._id,
      learnerId: req.user._id,
    });
    if (!enrollment) return res.status(403).json({ message: 'Enroll in this course before recording learning activity.' });
    await recordCourseVisit(course._id, req.user._id);
    return res.json({ recorded: true });
  } catch (error) {
    return respondError(res, error, 'Unable to record course activity.', '[INDIVIDUAL COURSE ACTIVITY ERROR]');
  }
};

exports.recordCourseHeartbeat = async (req, res) => {
  try {
    if (typeof req.body?.active !== 'boolean') {
      return res.status(400).json({ message: 'active must be a boolean.' });
    }
    const course = await findPublishedCourse(req.params.courseId);
    if (!course) return res.status(404).json({ message: 'Published course not found.' });
    const enrollment = await PlatformCourseEnrollment.exists({
      courseId: course._id,
      learnerId: req.user._id,
    });
    if (!enrollment) {
      return res.status(403).json({ message: 'Enroll in this course before recording learning activity.' });
    }
    const result = await recordCourseHeartbeat({
      courseId: course._id,
      learnerId: req.user._id,
      sessionId: req.body?.sessionId,
      heartbeatId: req.body?.heartbeatId,
      active: req.body.active,
    });
    return res.json(result);
  } catch (error) {
    return respondError(res, error, 'Unable to record course activity.', '[INDIVIDUAL COURSE HEARTBEAT ERROR]');
  }
};

exports.getCourseLeaderboard = async (req, res) => {
  try {
    const course = await findPublishedCourse(req.params.courseId);
    if (!course) return res.status(404).json({ message: 'Published course not found.' });
    const enrollment = await PlatformCourseEnrollment.exists({
      courseId: course._id,
      learnerId: req.user._id,
    });
    if (!enrollment) return res.status(403).json({ message: 'Enroll in this course to view its leaderboard.' });
    const leaderboard = await getCourseLeaderboard(course._id, req.user._id);
    return res.json(leaderboard);
  } catch (error) {
    return respondError(res, error, 'Unable to load the course leaderboard.', '[INDIVIDUAL COURSE LEADERBOARD ERROR]');
  }
};

exports.askCourseAssistant = async (req, res) => {
  try {
    const course = await findPublishedCourse(req.params.courseId);
    if (!course) return res.status(404).json({ message: 'Published course not found.' });
    const progress = await findEnrolledProgress(course._id, req.user._id);
    const availableChapterKeys = getCourseUnits(progress)
      .filter((unit) => !unit.locked)
      .map((unit) => unit.id);
    const result = await askPlatformCourseQuestion(
      course._id,
      req.body?.message,
      req.body?.history,
      availableChapterKeys
    );
    return res.json(result);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ code: error.code, message: error.message });
    console.error('[INDIVIDUAL COURSE ASSISTANT ERROR]', error);
    return res.status(502).json({ message: 'The course assistant is temporarily unavailable.' });
  }
};

exports.askLearningAssistant = async (req, res) => {
  try {
    const result = await askIndividualLearnerQuestion(
      req.user._id,
      req.body?.message,
      req.body?.history
    );
    return res.json(result);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ code: error.code, message: error.message });
    console.error('[INDIVIDUAL LEARNING ASSISTANT ERROR]', error);
    return res.status(502).json({ message: 'The learning assistant is temporarily unavailable.' });
  }
};

exports.getCourse = async (req, res) => {
  try {
    const course = await findPublishedCourse(req.params.courseId);
    if (!course) return res.status(404).json({ message: 'Published course not found.' });
    const progress = await findEnrolledProgress(course._id, req.user._id);
    const submissions = Object.fromEntries(progress.submissionsByAssignment);
    const units = getCourseUnits(progress);
    const unitByKey = new Map(units.map((unit) => [unit.id, unit]));
    const lessons = progress.lessons.map((lesson) => ({
      id: String(lesson._id),
      title: lesson.title,
      description: lesson.description,
      kind: lesson.kind,
      content: !unitByKey.get(getChapter(lesson).key)?.locked && lesson.kind === 'text' ? lesson.textContent : '',
      externalUrl: unitByKey.get(getChapter(lesson).key)?.locked ? '' : lesson.externalUrl,
      fileUrl: !unitByKey.get(getChapter(lesson).key)?.locked && ['pdf', 'image', 'video'].includes(lesson.kind)
        ? `/api/individual-learning/courses/${course._id}/lessons/${lesson._id}/file`
        : '',
      completed: (progress.enrollment.completedLessonIds || []).some((id) => String(id) === String(lesson._id)),
      completionQuestion: unitByKey.get(getChapter(lesson).key)?.locked ? '' : lesson.completionQuestion,
      orderIndex: lesson.orderIndex,
      chapterKey: getChapter(lesson).key,
      chapterTitle: getChapter(lesson).title,
      chapterOrderIndex: getChapter(lesson).orderIndex,
      subtopicTitle: lesson.subtopicTitle || '',
      unitLocked: Boolean(unitByKey.get(getChapter(lesson).key)?.locked),
    }));
    const assignments = progress.assignments.map((assignment) => {
      const submission = submissions[String(assignment._id)];
      return {
        id: String(assignment._id),
        title: assignment.title,
        instructions: unitByKey.get(getChapter(assignment).key)?.locked
          ? 'Complete the previous unit to unlock this task.'
          : assignment.instructions,
        isRequired: assignment.isRequired,
        maxScore: assignment.maxScore,
        passMark: assignment.passMark,
        orderIndex: assignment.orderIndex,
        chapterKey: getChapter(assignment).key,
        chapterTitle: getChapter(assignment).title,
        chapterOrderIndex: getChapter(assignment).orderIndex,
        subtopicTitle: assignment.subtopicTitle || '',
        unitLocked: Boolean(unitByKey.get(getChapter(assignment).key)?.locked),
        submission: submission && !unitByKey.get(getChapter(assignment).key)?.locked ? {
          status: submission.status,
          score: submission.score,
          feedback: submission.feedback,
          answer: submission.answer,
          submittedAt: submission.submittedAt,
          reviewedAt: submission.reviewedAt,
          gradingMethod: submission.gradingMethod,
          passed: submission.status === 'graded' && Number(submission.score) >= assignment.passMark,
        } : null,
      };
    });
    const pendingPayment = await PlatformCoursePayment.findOne({
      courseId: course._id,
      learnerId: req.user._id,
      status: 'pending',
      createdAt: mongoose.trusted({ $gt: new Date(Date.now() - 10 * 60 * 1000) }),
    }).sort({ createdAt: -1 }).select('_id').lean();
    return res.json({
      course: courseView(course, progress.enrollment, progress),
      lessons,
      assignments,
      units: units.map((unit) => ({
        id: unit.id,
        title: unit.title,
        orderIndex: unit.orderIndex,
        completed: unit.completed,
        locked: unit.locked,
        progressPercent: unit.progressPercent,
        lessonCount: unit.lessons.length,
        taskCount: unit.assignments.length,
      })),
      completionEligible: progress.eligible,
      pendingPayment: pendingPayment ? { paymentId: String(pendingPayment._id), status: 'pending' } : null,
    });
  } catch (error) {
    return respondError(res, error, 'Unable to load course content.', '[INDIVIDUAL COURSE DETAIL ERROR]');
  }
};

exports.completeLesson = async (req, res) => {
  try {
    const course = await findPublishedCourse(req.params.courseId);
    if (!course) return res.status(404).json({ message: 'Published course not found.' });
    const progress = await findEnrolledProgress(course._id, req.user._id);
    const lesson = await PlatformCourseLesson.findOne({
      _id: req.params.lessonId,
      courseId: course._id,
      isPublished: true,
    }).select('+completionAnswerHash +completionAnswerSalt');
    if (!lesson) return res.status(404).json({ message: 'Course lesson not found.' });
    const unit = getCourseUnits(progress).find((item) => item.id === getChapter(lesson).key);
    if (unit?.locked) {
      return res.status(409).json({ message: 'Complete the previous chapter and its required tasks before starting this one.' });
    }
    if (!lesson.completionQuestion || !lesson.completionAnswerHash || !lesson.completionAnswerSalt) {
      return res.status(409).json({ message: 'This lesson is missing its completion check. Contact the course administrator.' });
    }
    if (!answerMatchesLesson(
      req.body?.answer,
      lesson.completionAnswerSalt,
      lesson.completionAnswerHash
    )) {
      return res.status(400).json({ message: 'That answer does not match the lesson completion check.' });
    }
    const enrollment = await PlatformCourseEnrollment.findOneAndUpdate(
      { courseId: course._id, learnerId: req.user._id },
      { $addToSet: { completedLessonIds: lesson._id } },
      { returnDocument: 'after' }
    );
    if (!enrollment) return res.status(403).json({ message: 'Enroll in this course before marking lessons complete.' });
    await recordCourseVisit(course._id, req.user._id);
    const xpAwarded = await awardLessonXp(course._id, req.user._id, lesson._id);
    const updatedProgress = await getCourseProgress(course._id, req.user._id);
    await refreshEnrollmentCompletion(updatedProgress);
    return res.json({
      progressPercent: updatedProgress.percent,
      completionEligible: updatedProgress.eligible,
      xpAwarded: xpAwarded ? 10 : 0,
    });
  } catch (error) {
    return respondError(res, error, 'Unable to update lesson progress.', '[INDIVIDUAL LESSON PROGRESS ERROR]');
  }
};

exports.submitAssignment = async (req, res) => {
  try {
    const course = await findPublishedCourse(req.params.courseId);
    if (!course) return res.status(404).json({ message: 'Published course not found.' });
    const progress = await findEnrolledProgress(course._id, req.user._id);
    const assignment = await PlatformCourseAssignment.findOne({
      _id: req.params.assignmentId,
      courseId: course._id,
      isPublished: true,
    }).select('+answerKey');
    if (!assignment) return res.status(404).json({ message: 'Course assignment not found.' });
    const unit = getCourseUnits(progress).find((item) => item.id === getChapter(assignment).key);
    if (unit?.locked) {
      return res.status(409).json({ message: 'Complete the previous chapter and its required tasks before submitting this task.' });
    }
    const answer = String(req.body?.answer || '').trim();
    if (!answer || answer.length > 20000) return res.status(400).json({ message: 'Assignment answer must contain 1 to 20,000 characters.' });
    const previous = await PlatformCourseAssignmentSubmission.findOne({
      assignmentId: assignment._id,
      learnerId: req.user._id,
    });
    if (previous?.status === 'graded' && Number(previous.score) >= assignment.passMark) {
      return res.status(409).json({ message: 'This assignment has already been passed.' });
    }
    if (previous?.status === 'review') {
      return res.status(409).json({ message: 'This task is awaiting administrator review. You can try again after it has been graded.' });
    }
    const submittedAt = new Date();
    const submission = await PlatformCourseAssignmentSubmission.findOneAndUpdate(
      { assignmentId: assignment._id, learnerId: req.user._id },
      {
        $set: {
          courseId: course._id,
          answer,
          status: 'submitted',
          score: null,
          feedback: '',
          gradingMethod: 'needs_review',
          gradingModel: '',
          gradingChunkCount: 0,
          submittedAt,
          reviewedBy: null,
          reviewedAt: null,
        },
      },
      { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    let grade;
    try {
      grade = await gradeCourseSubmission({ assignment, answer });
    } catch (gradingError) {
      console.error('[PLATFORM COURSE AUTO-GRADING ERROR]', {
        courseId: String(course._id),
        assignmentId: String(assignment._id),
        submissionId: String(submission._id),
        code: gradingError.code,
        message: gradingError.message,
      });
      submission.status = 'review';
      submission.score = null;
      submission.feedback = 'Your work was saved, but automatic grading needs attention. A course administrator will review it.';
      submission.gradingMethod = 'needs_review';
      submission.gradingModel = '';
      submission.gradingChunkCount = 0;
      await submission.save();
      return res.status(202).json({
        message: 'Your work was saved. Automatic grading is temporarily unavailable, so an administrator will review it.',
        submission: { status: submission.status, submittedAt: submission.submittedAt },
      });
    }
    submission.status = 'graded';
    submission.score = grade.score;
    submission.feedback = grade.feedback;
    submission.gradingMethod = 'ai';
    submission.gradingModel = grade.model;
    submission.gradingChunkCount = grade.chunkCount;
    submission.reviewedAt = new Date();
    await submission.save();
    await recordGradeEvent({
      courseId: course._id,
      learnerId: req.user._id,
      assignment,
      score: grade.score,
      gradedAt: submission.reviewedAt,
    });
    await awardAssignmentXp(course._id, req.user._id, assignment, submission);
    const updatedProgress = await getCourseProgress(course._id, req.user._id);
    await refreshEnrollmentCompletion(updatedProgress);
    return res.status(201).json({
      message: 'Task submitted and automatically graded.',
      submission: {
        status: submission.status,
        score: submission.score,
        feedback: submission.feedback,
        gradingMethod: submission.gradingMethod,
        submittedAt: submission.submittedAt,
        passed: submission.score >= assignment.passMark,
        progressPercent: updatedProgress.percent,
      },
    });
  } catch (error) {
    return respondError(res, error, 'Unable to submit assignment.', '[INDIVIDUAL ASSIGNMENT SUBMISSION ERROR]');
  }
};

exports.downloadLesson = async (req, res) => {
  try {
    const accessibleFile = await findAccessibleLessonFile(
      req.params.courseId,
      req.params.lessonId,
      req.user
    );
    if (!accessibleFile) return res.status(404).json({ message: 'Course lesson or file not found.' });
    const { course, lesson } = accessibleFile;
    const filePath = resolveCourseFilePath(lesson, course._id);
    return await sendCourseFile(req, res, filePath, lesson.mimeType, lesson.fileName);
  } catch (error) {
    if (error.code === 'ENOENT') return res.status(404).json({ message: 'Course file not found.' });
    return respondError(res, error, 'Unable to load course file.', '[INDIVIDUAL COURSE FILE ERROR]');
  }
};

exports.createLessonFileAccess = async (req, res) => {
  try {
    const accessibleFile = await findAccessibleLessonFile(
      req.params.courseId,
      req.params.lessonId,
      req.user
    );
    if (!accessibleFile || !['image', 'video'].includes(accessibleFile.lesson.kind)) {
      return res.status(404).json({ message: 'Course lesson or file not found.' });
    }

    const { course, lesson } = accessibleFile;
    const accessToken = createCourseLessonMediaToken({
      userId: req.user._id,
      courseId: course._id,
      lessonId: lesson._id,
    });
    const fileUrl = `/api/individual-learning/courses/${encodeURIComponent(course._id)}/lessons/${encodeURIComponent(lesson._id)}/file/stream?accessToken=${encodeURIComponent(accessToken)}`;
    res.setHeader('Cache-Control', 'private, no-store');
    return res.json({ fileUrl });
  } catch (error) {
    return respondError(res, error, 'Unable to prepare course media.', '[INDIVIDUAL COURSE MEDIA ACCESS ERROR]');
  }
};

exports.streamLessonMedia = async (req, res) => {
  const ticket = verifyCourseLessonMediaToken(req.query.accessToken, req.params);
  if (!ticket) return res.status(401).json({ message: 'This media link is invalid or has expired. Retry loading the resource.' });

  try {
    const course = await findPublishedCourse(req.params.courseId);
    if (!course) return res.status(404).json({ message: 'Course file not found.' });
    const lesson = await PlatformCourseLesson.findOne({
      _id: req.params.lessonId,
      courseId: course._id,
      isPublished: true,
      kind: { $in: ['image', 'video'] },
    }).select('+filePath +storageProvider +storageKey');
    if (!lesson) return res.status(404).json({ message: 'Course file not found.' });

    res.setHeader('Referrer-Policy', 'no-referrer');
    const filePath = resolveCourseFilePath(lesson, course._id);
    return await sendCourseFile(req, res, filePath, lesson.mimeType, lesson.fileName);
  } catch (error) {
    if (error.code === 'ENOENT') return res.status(404).json({ message: 'Course file not found.' });
    return respondError(res, error, 'Unable to load course media.', '[INDIVIDUAL COURSE MEDIA STREAM ERROR]');
  }
};

exports.startCertificatePayment = async (req, res) => {
  try {
    const course = await findPublishedCourse(req.params.courseId);
    if (!course) return res.status(404).json({ message: 'Published course not found.' });
    const progress = await findEnrolledProgress(course._id, req.user._id);
    if (!progress.eligible) return res.status(409).json({ message: 'Complete every lesson and pass all required assignments before paying for a certificate.' });
    if (!Number.isSafeInteger(course.certificateFee) || course.certificateFee < 1) {
      return res.status(503).json({ message: 'The System Admin has not configured this course certificate fee yet.' });
    }
    const existingCertificate = await PlatformCourseCertificate.exists({ courseId: course._id, learnerId: req.user._id });
    if (existingCertificate) return res.status(409).json({ message: 'A certificate has already been issued for this course.' });
    const reviewPayment = await PlatformCoursePayment.exists({
      courseId: course._id,
      learnerId: req.user._id,
      status: 'review',
    });
    if (reviewPayment) return res.status(409).json({ message: 'A previous payment requires support reconciliation before another attempt.' });
    const pendingPayment = await PlatformCoursePayment.findOne({
      courseId: course._id,
      learnerId: req.user._id,
      status: 'pending',
      createdAt: mongoose.trusted({ $gt: new Date(Date.now() - 10 * 60 * 1000) }),
    }).sort({ createdAt: -1 }).select('_id').lean();
    if (pendingPayment) {
      return res.status(202).json({
        paymentId: String(pendingPayment._id),
        amount: course.certificateFee,
        message: 'An M-Pesa prompt is already pending for this course.',
      });
    }
    if (!isDarajaConfigured()) return res.status(503).json({ message: 'Online M-Pesa checkout is not configured. Please contact support.' });
    const phone = normalizePhone(req.body?.phone);
    if (!phone) return res.status(400).json({ message: 'Enter a valid Kenyan mobile number.' });

    const callbackToken = crypto.randomBytes(32).toString('hex');
    const payment = await PlatformCoursePayment.create({
      courseId: course._id,
      learnerId: req.user._id,
      amount: course.certificateFee,
      phone,
      callbackTokenHash: hashToken(callbackToken),
    });
    try {
      const push = await initiateCourseCertificateStkPush({
        phone,
        amount: payment.amount,
        courseId: course._id,
        callbackToken,
      });
      payment.checkoutRequestId = push.checkoutRequestId;
      payment.merchantRequestId = push.merchantRequestId;
      await payment.save();
      return res.status(202).json({
        paymentId: String(payment._id),
        amount: payment.amount,
        message: push.message,
      });
    } catch (error) {
      payment.status = 'failed';
      payment.paymentResultDescription = cleanText(error.message, 500);
      await payment.save();
      throw error;
    }
  } catch (error) {
    return respondError(res, error, 'Unable to start certificate payment.', '[COURSE CERTIFICATE PAYMENT START ERROR]');
  }
};

exports.getCertificatePaymentStatus = async (req, res) => {
  try {
    const payment = await PlatformCoursePayment.findOne({
      _id: req.params.paymentId,
      learnerId: req.user._id,
    });
    if (!payment) return res.status(404).json({ message: 'Payment status not found.' });
    let certificate = null;
    if (payment.status === 'success') {
      const issued = await PlatformCourseCertificate.findOne({
        courseId: payment.courseId,
        learnerId: payment.learnerId,
      }).select('+verificationCodeEncrypted');
      if (issued) {
        const code = decryptCode(issued.verificationCodeEncrypted);
        certificate = {
          id: String(issued._id),
          verificationCode: code,
          verificationUrl: verificationUrl(code),
          snapshot: issued.snapshot,
          issuedAt: issued.issuedAt,
        };
      }
    }
    return res.json({
      status: payment.status,
      amount: payment.amount,
      receipt: payment.mpesaReceiptNumber,
      message: payment.paymentResultDescription,
      certificate,
    });
  } catch (error) {
    return respondError(res, error, 'Unable to check certificate payment.', '[CERTIFICATE PAYMENT STATUS ERROR]');
  }
};

exports.listCertificates = async (req, res) => {
  try {
    const certificates = await PlatformCourseCertificate.find({
      learnerId: req.user._id,
      status: 'active',
    })
      .select('+verificationCodeEncrypted')
      .populate('courseId', 'title code')
      .sort({ issuedAt: -1 });
    return res.json({
      certificates: certificates.map((certificate) => {
        const code = decryptCode(certificate.verificationCodeEncrypted);
        return {
          id: String(certificate._id),
          course: certificate.courseId,
          verificationCode: code,
          verificationUrl: verificationUrl(code),
          snapshot: certificate.snapshot,
          issuedAt: certificate.issuedAt,
        };
      }),
    });
  } catch (error) {
    return respondError(res, error, 'Unable to load certificates.', '[INDIVIDUAL CERTIFICATE LIST ERROR]');
  }
};

exports.verifyCertificate = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const code = String(req.params.code || '').toUpperCase();
  if (!HASH_PATTERN.test(code)) return res.status(404).json({ status: 'not_found', message: 'No matching certificate was found.' });
  try {
    const certificate = await PlatformCourseCertificate.findOne({
      verificationCodeHash: hashToken(code),
    }).select('+verificationCodeHash +signature').lean();
    if (!certificate) return res.status(404).json({ status: 'not_found', message: 'No matching certificate was found.' });
    if (!verifyCourseCertificate(certificate)) {
      console.error('[COURSE CERTIFICATE SIGNATURE MISMATCH]', String(certificate._id));
      return res.status(500).json({ status: 'unavailable', message: 'Certificate authenticity could not be confirmed.' });
    }
    if (certificate.status !== 'active') {
      return res.status(410).json({ status: 'revoked', message: 'This certificate has been revoked.' });
    }
    return res.json({
      status: 'verified',
      certificate: {
        courseTitle: certificate.snapshot?.courseTitle || '',
        learnerName: certificate.snapshot?.learnerName || '',
        issuerName: certificate.snapshot?.template?.issuerName || '',
        logoUrl: certificate.snapshot?.template?.logoUrl || '',
        issuedAt: certificate.issuedAt,
        verificationCode: code,
      },
    });
  } catch (error) {
    return respondError(res, error, 'Certificate verification is temporarily unavailable.', '[COURSE CERTIFICATE VERIFY ERROR]');
  }
};

