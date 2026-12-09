const crypto = require('crypto');
const PlatformCourse = require('../models/PlatformCourse');
const PlatformCourseAssignment = require('../models/PlatformCourseAssignment');
const PlatformCourseAssignmentSubmission = require('../models/PlatformCourseAssignmentSubmission');
const PlatformCourseCertificate = require('../models/PlatformCourseCertificate');
const PlatformCourseEnrollment = require('../models/PlatformCourseEnrollment');
const PlatformCourseLesson = require('../models/PlatformCourseLesson');
const PlatformCertificateTemplate = require('../models/PlatformCertificateTemplate');
const { generateVerificationCode, sanitizeSnapshot } = require('./documentVerificationService');

function signingKey() {
  const key = process.env.DOCUMENT_SIGNING_SECRET || process.env.JWT_SECRET;
  if (!key || key.length < 32) {
    const error = new Error('Certificate signing is not configured.');
    error.statusCode = 503;
    throw error;
  }
  return key;
}

function certificateSignature(certificate) {
  const payload = JSON.stringify({
    courseId: String(certificate.courseId),
    learnerId: String(certificate.learnerId),
    issuedAt: new Date(certificate.issuedAt).toISOString(),
    verificationCodeHash: certificate.verificationCodeHash,
    snapshot: certificate.snapshot,
  });
  return crypto.createHmac('sha256', signingKey()).update(payload).digest('hex');
}

function encryptCode(code) {
  const key = crypto.createHash('sha256').update(signingKey()).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}

function decryptCode(value) {
  const key = crypto.createHash('sha256').update(signingKey()).digest();
  const payload = Buffer.from(String(value || ''), 'base64url');
  if (payload.length < 29) throw new Error('Certificate verification code is unavailable.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, payload.subarray(0, 12));
  decipher.setAuthTag(payload.subarray(12, 28));
  return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]).toString('utf8');
}

async function getCourseProgress(courseId, learnerId, session) {
  const many = (model, filter) => {
    const result = model.find(filter);
    return session ? result.session(session) : result;
  };
  const courseQuery = PlatformCourse.findById(courseId);
  const enrollmentQuery = PlatformCourseEnrollment.findOne({ courseId, learnerId });
  if (session) {
    courseQuery.session(session);
    enrollmentQuery.session(session);
  }
  const [course, lessons, assignments, enrollment, submissions] = await Promise.all([
    courseQuery.lean(),
    many(PlatformCourseLesson, { courseId, isPublished: true }).sort({ chapterOrderIndex: 1, orderIndex: 1 }).lean(),
    many(PlatformCourseAssignment, { courseId, isPublished: true }).sort({ chapterOrderIndex: 1, orderIndex: 1 }).lean(),
    enrollmentQuery,
    many(PlatformCourseAssignmentSubmission, { courseId, learnerId }).lean(),
  ]);
  if (!course || !enrollment) return null;

  const completedLessons = new Set((enrollment.completedLessonIds || []).map(String));
  const submissionsByAssignment = new Map(submissions.map((submission) => [
    String(submission.assignmentId),
    submission,
  ]));
  const requiredAssignments = assignments.filter((assignment) => assignment.isRequired);
  const passedAssignments = requiredAssignments.filter((assignment) => {
    const submission = submissionsByAssignment.get(String(assignment._id));
    return submission?.status === 'graded' && Number(submission.score) >= assignment.passMark;
  });
  const completedLessonCount = lessons.filter((lesson) => (
    completedLessons.has(String(lesson._id))
  )).length;
  const totalRequirements = lessons.length + requiredAssignments.length;
  const completedRequirements = completedLessonCount + passedAssignments.length;
  const percent = totalRequirements
    ? Math.round((completedRequirements / totalRequirements) * 100)
    : 0;
  const eligible = lessons.length > 0
    && lessons.every((lesson) => Boolean(lesson.completionQuestion))
    && completedLessonCount === lessons.length
    && passedAssignments.length === requiredAssignments.length;

  return {
    course,
    lessons,
    assignments,
    enrollment,
    submissionsByAssignment,
    completedLessonCount,
    requiredAssignmentCount: requiredAssignments.length,
    passedAssignmentCount: passedAssignments.length,
    percent,
    eligible,
  };
}

async function refreshEnrollmentCompletion(progress, session) {
  const status = progress.eligible ? 'completed' : 'enrolled';
  progress.enrollment.status = status;
  progress.enrollment.completedAt = progress.eligible
    ? (progress.enrollment.completedAt || new Date())
    : null;
  if (session) await progress.enrollment.save({ session });
  else await progress.enrollment.save();
}

async function issueCourseCertificate({ course, learner, payment, session }) {
  const progress = await getCourseProgress(course._id, learner._id, session);
  if (!progress?.eligible) {
    const error = new Error('The learner has not completed all lessons and required assignments.');
    error.statusCode = 409;
    throw error;
  }
  const existing = await PlatformCourseCertificate.findOne({
    courseId: course._id,
    learnerId: learner._id,
  }).session(session);
  if (existing) return { certificate: existing, verificationCode: decryptCode(existing.verificationCodeEncrypted) };

  const template = await PlatformCertificateTemplate.findOne({ key: 'default' }).lean();
  const code = generateVerificationCode();
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  const issuedAt = new Date();
  const snapshot = sanitizeSnapshot({
    learnerName: learner.name || learner.email,
    learnerEmail: learner.email,
    courseTitle: course.title,
    courseCode: course.code,
    issuedAt: issuedAt.toISOString(),
    feePaid: payment.amount,
    currency: 'KES',
    template: {
      titleText: template?.titleText || 'Certificate of Completion',
      bodyText: template?.bodyText || 'This certifies that {learnerName} has successfully completed {courseTitle}.',
      issuerName: template?.issuerName || 'SomeshaKakuma',
      logoUrl: template?.logoUrl || '',
      primaryColor: template?.primaryColor || '#174d37',
      accentColor: template?.accentColor || '#c79a43',
    },
  });
  const [certificate] = await PlatformCourseCertificate.create([{
    courseId: course._id,
    learnerId: learner._id,
    paymentId: payment._id,
    verificationCodeHash: codeHash,
    verificationCodeEncrypted: encryptCode(code),
    snapshot,
    issuedAt,
  }], { session });
  certificate.signature = certificateSignature(certificate);
  await certificate.save({ session });
  return { certificate, verificationCode: code };
}

function verifyCourseCertificate(certificate) {
  const expected = Buffer.from(certificateSignature(certificate), 'hex');
  const actual = Buffer.from(String(certificate.signature || ''), 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function verificationUrl(code) {
  return `${String(process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '')}/verify/${encodeURIComponent(code)}`;
}

module.exports = {
  decryptCode,
  getCourseProgress,
  issueCourseCertificate,
  refreshEnrollmentCompletion,
  verifyCourseCertificate,
  verificationUrl,
};
