const crypto = require('crypto');
const fs = require('fs');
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
const { storeCourseFile, isCourseFilePath } = require('../services/platformCourseFiles');
const {
  decryptCode,
  getCourseProgress,
  refreshEnrollmentCompletion,
  verifyCourseCertificate,
  verificationUrl,
} = require('../services/platformCourseCertificateService');
const { HASH_PATTERN } = require('../services/documentVerificationService');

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

function normalizeLessonAnswer(value) {
  return String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function createLessonCompletionCheck(questionValue, answerValue) {
  const question = cleanText(questionValue, 1000);
  const answer = normalizeLessonAnswer(answerValue);
  if (!question || answer.length < 8 || answer.length > 200) {
    const error = new Error('Each lesson needs a completion question and an answer of 8 to 200 characters.');
    error.statusCode = 400;
    throw error;
  }
  const salt = crypto.randomBytes(16);
  return {
    completionQuestion: question,
    completionAnswerSalt: salt.toString('hex'),
    completionAnswerHash: crypto.scryptSync(answer, salt, 32).toString('hex'),
  };
}

function answerMatchesLesson(answerValue, saltHex, hashHex) {
  if (!/^[a-f0-9]{32}$/i.test(String(saltHex || '')) || !/^[a-f0-9]{64}$/i.test(String(hashHex || ''))) {
    return false;
  }
  const answer = normalizeLessonAnswer(answerValue);
  if (answer.length < 1 || answer.length > 200) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(answer, Buffer.from(saltHex, 'hex'), 32);
  return crypto.timingSafeEqual(actual, expected);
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

function courseView(course, enrollment = null, progress = null) {
  return {
    id: String(course._id),
    code: course.code,
    title: course.title,
    description: course.description,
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

async function validateCourseFields(body, current = {}) {
  const title = body.title === undefined ? current.title : cleanText(body.title, 200);
  const description = body.description === undefined ? current.description : cleanText(body.description, 5000);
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
  return { title, description, category, level, certificateFee: fee };
}

exports.listAdminCourses = async (_req, res) => {
  try {
    const courses = await PlatformCourse.find().sort({ updatedAt: -1 }).lean();
    const rows = await Promise.all(courses.map(async (course) => {
      const [lessons, assignments, enrollmentCount] = await Promise.all([
        PlatformCourseLesson.find({ courseId: course._id }).sort({ orderIndex: 1 }).lean(),
        PlatformCourseAssignment.find({ courseId: course._id }).sort({ orderIndex: 1 }).lean(),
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
  try {
    const fields = await validateCourseFields(req.body || {});
    const course = await PlatformCourse.create({
      ...fields,
      code: crypto.randomBytes(4).toString('hex').toUpperCase(),
      createdBy: req.user._id,
    });
    return res.status(201).json({ course });
  } catch (error) {
    return respondError(res, error, 'Unable to create the course.', '[PLATFORM COURSE CREATE ERROR]');
  }
};

exports.updateCourse = async (req, res) => {
  try {
    if (!validId(req.params.courseId)) return res.status(404).json({ message: 'Course not found.' });
    const course = await PlatformCourse.findById(req.params.courseId);
    if (!course) return res.status(404).json({ message: 'Course not found.' });
    const fields = await validateCourseFields(req.body || {}, course);
    const nextStatus = req.body.status || course.status;
    if (nextStatus === 'published') {
      const lessons = await PlatformCourseLesson.find({ courseId: course._id, isPublished: true })
        .select('+completionAnswerHash')
        .lean();
      if (!lessons.length) return res.status(409).json({ message: 'Add at least one published lesson before publishing this course.' });
      if (lessons.some((lesson) => !lesson.completionQuestion || !lesson.completionAnswerHash)) {
        return res.status(409).json({ message: 'Add a completion question and answer to every lesson before publishing this course.' });
      }
    }
    Object.assign(course, fields, {
      status: nextStatus,
      publishedAt: nextStatus === 'published' ? (course.publishedAt || new Date()) : course.publishedAt,
    });
    await course.save();
    return res.json({ course });
  } catch (error) {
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
      if (req.file.mimetype !== 'application/pdf' && !req.file.mimetype.startsWith('video/')) {
        await fs.promises.unlink(req.file.path).catch(() => {});
        const error = new Error('Upload a PDF or video file for a file-based lesson.');
        error.statusCode = 400;
        throw error;
      }
      storedFile = await storeCourseFile(req.file, course._id);
      if (storedFile.mimeType === 'application/pdf') kind = 'pdf';
      else if (storedFile.mimeType.startsWith('video/')) kind = 'video';
      else {
        const error = new Error('Upload a PDF or video file for a file-based lesson.');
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
      return res.status(400).json({ message: 'Upload a PDF/video file, or choose text or HTTPS link content.' });
    }

    const lesson = await PlatformCourseLesson.create({
      courseId: course._id,
      title,
      description,
      kind,
      ...content,
      ...completionCheck,
      orderIndex: Math.max(0, Number.parseInt(req.body?.orderIndex, 10) || 0),
    });
    const safeLesson = lesson.toObject();
    delete safeLesson.filePath;
    delete safeLesson.completionAnswerHash;
    delete safeLesson.completionAnswerSalt;
    return res.status(201).json({ lesson: safeLesson });
  } catch (error) {
    if (req.file?.path && !storedFile) {
      await fs.promises.unlink(req.file.path).catch((cleanupError) => {
        if (cleanupError.code !== 'ENOENT') console.error('[PLATFORM COURSE STAGING CLEANUP ERROR]', cleanupError);
      });
    }
    if (storedFile?.filePath) {
      await fs.promises.unlink(storedFile.filePath).catch((cleanupError) => {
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
    if (req.body?.orderIndex !== undefined) {
      const orderIndex = Number(req.body.orderIndex);
      if (!Number.isSafeInteger(orderIndex) || orderIndex < 0) return res.status(400).json({ message: 'Lesson order must be a non-negative integer.' });
      lesson.orderIndex = orderIndex;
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
    }).select('+filePath');
    if (!lesson) return res.status(404).json({ message: 'Course lesson not found.' });
    if (lesson.filePath && isCourseFilePath(lesson.filePath, lesson.courseId)) {
      await fs.promises.unlink(lesson.filePath).catch((error) => {
        if (error.code !== 'ENOENT') console.error('[PLATFORM COURSE FILE DELETE ERROR]', error);
      });
    }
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
    if (!title || !Number.isSafeInteger(maxScore) || maxScore < 1 || !Number.isSafeInteger(passMark) || passMark < 0 || passMark > maxScore) {
      return res.status(400).json({ message: 'Provide a title, a positive maximum score, and a passing score from zero to the maximum.' });
    }
    const assignment = await PlatformCourseAssignment.create({
      courseId: course._id,
      title,
      instructions: cleanText(req.body?.instructions, 10000),
      isRequired: req.body?.isRequired !== false && req.body?.isRequired !== 'false',
      maxScore,
      passMark,
      orderIndex: Math.max(0, Number.parseInt(req.body?.orderIndex, 10) || 0),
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
    });
    if (!assignment) return res.status(404).json({ message: 'Course assignment not found.' });
    const maxScore = req.body?.maxScore === undefined ? assignment.maxScore : Number(req.body.maxScore);
    const passMark = req.body?.passMark === undefined ? assignment.passMark : Number(req.body.passMark);
    if (!Number.isSafeInteger(maxScore) || maxScore < 1 || !Number.isSafeInteger(passMark) || passMark < 0 || passMark > maxScore) {
      return res.status(400).json({ message: 'Passing score must be an integer from zero to the maximum score.' });
    }
    if (req.body?.title !== undefined) assignment.title = cleanText(req.body.title, 200);
    if (req.body?.instructions !== undefined) assignment.instructions = cleanText(req.body.instructions, 10000);
    if (req.body?.isRequired !== undefined) assignment.isRequired = req.body.isRequired === true || req.body.isRequired === 'true';
    if (req.body?.isPublished !== undefined) assignment.isPublished = req.body.isPublished === true || req.body.isPublished === 'true';
    assignment.maxScore = maxScore;
    assignment.passMark = passMark;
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
    const submissions = await PlatformCourseAssignmentSubmission.find(filter)
      .populate('courseId', 'title code')
      .populate('assignmentId', 'title maxScore passMark isRequired')
      .populate('learnerId', 'name email')
      .sort({ status: 1, submittedAt: 1 })
      .limit(500)
      .lean();
    return res.json({ submissions });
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
    submission.reviewedBy = req.user._id;
    submission.reviewedAt = new Date();
    await submission.save();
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
      { new: true, upsert: true, setDefaultsOnInsert: true }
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
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    ).lean();
    return res.json({ template });
  } catch (error) {
    return respondError(res, error, 'Unable to save certificate template.', '[CERTIFICATE TEMPLATE UPDATE ERROR]');
  }
};

exports.listCourses = async (req, res) => {
  try {
    const courses = await PlatformCourse.find({ status: 'published' }).sort({ category: 1, title: 1 }).lean();
    const enrollments = await PlatformCourseEnrollment.find({ learnerId: req.user._id }).lean();
    const enrollmentByCourse = new Map(enrollments.map((enrollment) => [String(enrollment.courseId), enrollment]));
    const views = await Promise.all(courses.map(async (course) => {
      const enrollment = enrollmentByCourse.get(String(course._id));
      const progress = enrollment ? await getCourseProgress(course._id, req.user._id) : null;
      return courseView(course, enrollment, progress);
    }));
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
      { upsert: true, new: true, setDefaultsOnInsert: true }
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

exports.getCourse = async (req, res) => {
  try {
    const course = await findPublishedCourse(req.params.courseId);
    if (!course) return res.status(404).json({ message: 'Published course not found.' });
    const progress = await findEnrolledProgress(course._id, req.user._id);
    const submissions = Object.fromEntries(progress.submissionsByAssignment);
    const lessons = progress.lessons.map((lesson) => ({
      id: String(lesson._id),
      title: lesson.title,
      description: lesson.description,
      kind: lesson.kind,
      content: lesson.kind === 'text' ? lesson.textContent : '',
      externalUrl: lesson.externalUrl,
      fileUrl: ['pdf', 'video'].includes(lesson.kind)
        ? `/api/individual-learning/courses/${course._id}/lessons/${lesson._id}/file`
        : '',
      completed: (progress.enrollment.completedLessonIds || []).some((id) => String(id) === String(lesson._id)),
      completionQuestion: lesson.completionQuestion,
      orderIndex: lesson.orderIndex,
    }));
    const assignments = progress.assignments.map((assignment) => {
      const submission = submissions[String(assignment._id)];
      return {
        id: String(assignment._id),
        title: assignment.title,
        instructions: assignment.instructions,
        isRequired: assignment.isRequired,
        maxScore: assignment.maxScore,
        passMark: assignment.passMark,
        orderIndex: assignment.orderIndex,
        submission: submission ? {
          status: submission.status,
          score: submission.score,
          feedback: submission.feedback,
          answer: submission.answer,
          submittedAt: submission.submittedAt,
          passed: submission.status === 'graded' && Number(submission.score) >= assignment.passMark,
        } : null,
      };
    });
    const pendingPayment = await PlatformCoursePayment.findOne({
      courseId: course._id,
      learnerId: req.user._id,
      status: 'pending',
      createdAt: { $gt: new Date(Date.now() - 10 * 60 * 1000) },
    }).sort({ createdAt: -1 }).select('_id').lean();
    return res.json({
      course: courseView(course, progress.enrollment, progress),
      lessons,
      assignments,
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
    const enrolled = await PlatformCourseEnrollment.exists({
      courseId: course._id,
      learnerId: req.user._id,
    });
    if (!enrolled) return res.status(403).json({ message: 'Enroll in this course before marking lessons complete.' });
    const lesson = await PlatformCourseLesson.findOne({
      _id: req.params.lessonId,
      courseId: course._id,
      isPublished: true,
    }).select('+completionAnswerHash +completionAnswerSalt');
    if (!lesson) return res.status(404).json({ message: 'Course lesson not found.' });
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
      { new: true }
    );
    if (!enrollment) return res.status(403).json({ message: 'Enroll in this course before marking lessons complete.' });
    const progress = await getCourseProgress(course._id, req.user._id);
    await refreshEnrollmentCompletion(progress);
    return res.json({ progressPercent: progress.percent, completionEligible: progress.eligible });
  } catch (error) {
    return respondError(res, error, 'Unable to update lesson progress.', '[INDIVIDUAL LESSON PROGRESS ERROR]');
  }
};

exports.submitAssignment = async (req, res) => {
  try {
    const course = await findPublishedCourse(req.params.courseId);
    if (!course) return res.status(404).json({ message: 'Published course not found.' });
    const enrollment = await PlatformCourseEnrollment.findOne({ courseId: course._id, learnerId: req.user._id });
    if (!enrollment) return res.status(403).json({ message: 'Enroll in this course before submitting assignments.' });
    const assignment = await PlatformCourseAssignment.findOne({
      _id: req.params.assignmentId,
      courseId: course._id,
      isPublished: true,
    });
    if (!assignment) return res.status(404).json({ message: 'Course assignment not found.' });
    const answer = String(req.body?.answer || '').trim();
    if (!answer || answer.length > 20000) return res.status(400).json({ message: 'Assignment answer must contain 1 to 20,000 characters.' });
    const previous = await PlatformCourseAssignmentSubmission.findOne({
      assignmentId: assignment._id,
      learnerId: req.user._id,
    });
    if (previous?.status === 'graded' && Number(previous.score) >= assignment.passMark) {
      return res.status(409).json({ message: 'This assignment has already been passed.' });
    }
    const submission = await PlatformCourseAssignmentSubmission.findOneAndUpdate(
      { assignmentId: assignment._id, learnerId: req.user._id },
      {
        $set: {
          courseId: course._id,
          answer,
          status: 'submitted',
          score: null,
          feedback: '',
          submittedAt: new Date(),
          reviewedBy: null,
          reviewedAt: null,
        },
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    return res.status(201).json({ submission: { status: submission.status, submittedAt: submission.submittedAt } });
  } catch (error) {
    return respondError(res, error, 'Unable to submit assignment.', '[INDIVIDUAL ASSIGNMENT SUBMISSION ERROR]');
  }
};

exports.downloadLesson = async (req, res) => {
  try {
    const course = await findPublishedCourse(req.params.courseId);
    if (!course) return res.status(404).json({ message: 'Course lesson not found.' });
    if (req.user.role !== 'system-admin') {
      const enrollment = await PlatformCourseEnrollment.exists({ courseId: course._id, learnerId: req.user._id });
      if (!enrollment) return res.status(404).json({ message: 'Course lesson not found.' });
    }
    const lesson = await PlatformCourseLesson.findOne({
      _id: req.params.lessonId,
      courseId: course._id,
      isPublished: true,
    }).select('+filePath');
    if (!lesson?.filePath || !isCourseFilePath(lesson.filePath, course._id)) {
      return res.status(404).json({ message: 'Course file not found.' });
    }
    const stat = await fs.promises.stat(lesson.filePath);
    if (!stat.isFile()) return res.status(404).json({ message: 'Course file not found.' });
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', lesson.mimeType);
    res.setHeader('Content-Disposition', 'inline');
    return res.sendFile(lesson.filePath);
  } catch (error) {
    if (error.code === 'ENOENT') return res.status(404).json({ message: 'Course file not found.' });
    return respondError(res, error, 'Unable to load course file.', '[INDIVIDUAL COURSE FILE ERROR]');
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
      createdAt: { $gt: new Date(Date.now() - 10 * 60 * 1000) },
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

