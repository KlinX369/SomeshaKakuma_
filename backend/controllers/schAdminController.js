const mongoose = require('mongoose');
const fs = require('fs');
const Schema = require('../models/Schema');
const School = require('../models/School');
const Class = require('../models/Class');
const ClassStream = require('../models/ClassStream');
const ClassSubject = require('../models/ClassSubject');
const Subject = require('../models/Subject');
const Cluster = require('../models/Cluster');
const Enrollment = require('../models/Enrollment');
const Department = require('../models/Department');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const { sendSecurityEmail } = require('../utils/sendEmail');
const smsService = require('../utils/sendSMS');
const emailOutboxService = require('../services/emailOutboxService');
const {
  fieldsForType,
  headersFromRows,
  parseImportFile,
  prepareImportRows,
  suggestMapping,
  validateMapping,
} = require('../services/studentImportService');

const getSchoolId = (req) => {
  if (!req.user.schoolId) {
    const err = new Error('No school assigned to this admin.');
    err.statusCode = 403;
    throw err;
  }
  return req.user.schoolId;
};

const respondError = (res, error, fallbackMessage, logTag) => {
  const status = error?.statusCode || 500;
  if (status >= 500 && logTag) console.error(logTag, error);
  return res.status(status).json({
    message: error?.statusCode ? error.message : (fallbackMessage || 'Request failed.'),
  });
};

const generatePassword = () => {
  return crypto.randomBytes(4).toString('hex') + '!A' + crypto.randomBytes(2).toString('hex');
};

function sanitizeNameForUsername(name) {
  return String(name || '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 20) || 'student';
}

function sanitizeCodeForSlug(code) {
  return String(code || '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'school';
}

const STUDENT_INVITATION_TTL_MS = 48 * 60 * 60 * 1000;

function hashInvitationToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function dispatchStudentInvitation(student, schoolDoc, token) {
  const frontendUrl = String(process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
  const invitationUrl = `${frontendUrl}/accept-invite?token=${encodeURIComponent(token)}`;
  const emails = [
    student.personalEmail ? { channel: 'student-email', recipient: student.personalEmail } : null,
    student.guardianEmail ? { channel: 'guardian-email', recipient: student.guardianEmail } : null,
  ].filter(Boolean).filter((contact, index, contacts) => (
    contacts.findIndex((candidate) => candidate.recipient.toLowerCase() === contact.recipient.toLowerCase()) === index
  ));
  const phones = [
    student.guardianPhone ? { channel: 'guardian-sms', recipient: student.guardianPhone } : null,
    student.studentPhone ? { channel: 'student-sms', recipient: student.studentPhone } : null,
  ].filter(Boolean).filter((contact, index, contacts) => (
    contacts.findIndex((candidate) => candidate.recipient.replace(/\D/g, '') === contact.recipient.replace(/\D/g, '')) === index
  ));
  const results = await Promise.all([
    ...emails.map(async ({ channel, recipient }) => {
      try {
        const queued = await emailOutboxService.enqueueEmail({
          recipient,
          template: 'student-invitation',
          subject: `Set up your SomeshaKakuma account — ${student.name}`,
          payload: {
            token,
            frontendUrl,
            name: student.name,
            schoolName: schoolDoc.name,
            loginEmail: student.email,
          },
          expiresAt: student.invitationExpiresAt,
          relatedUserId: student._id,
        });
        if (!queued) return { channel, status: 'failed', ok: false, error: 'email-not-queued' };
        return { channel, status: 'queued', ok: true };
      } catch (error) {
        console.error('[STUDENT_INVITATION_QUEUE_ERROR]', error.message);
        return { channel, status: 'failed', ok: false, error: 'email-queue-failed' };
      }
    }),
    ...phones.map(async ({ channel, recipient }) => {
      try {
        const delivery = await smsService.sendSMS(
          recipient,
          `SomeshaKakuma account for ${student.name}. Login: ${student.email}. Set your password using this one-time link (expires in 48 hours): ${invitationUrl}`
        );
        return { channel, status: delivery.ok ? (delivery.mocked ? 'mocked' : 'sent') : 'failed', ...delivery };
      } catch (error) {
        console.error('[STUDENT_INVITATION_SMS_ERROR]', error.message);
        return { channel, status: 'failed', ok: false, error: 'sms-delivery-failed' };
      }
    }),
  ]);
  return results;
}

async function issueStudentInvitation(student, schoolDoc) {
  await emailOutboxService.invalidatePendingStudentInvitations(student._id);
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + STUDENT_INVITATION_TTL_MS);
  student.invitationTokenHash = hashInvitationToken(token);
  student.invitationExpiresAt = expiresAt;
  await student.save();
  const dispatch = await dispatchStudentInvitation(student, schoolDoc, token);
  return dispatch;
}

async function createStaffUser(schoolId, body) {
  const { name, email, role, classId } = body;
  const allowedRoles = ['student', 'instructor', 'finance', 'librarian', 'academic'];
  if (!allowedRoles.includes(role)) {
    const error = new Error('You cannot assign this role.');
    error.statusCode = 403;
    throw error;
  }
  const normalizedEmail = String(email || '').toLowerCase().trim();
  if (!name || !normalizedEmail) {
    const error = new Error('Name and email are required.');
    error.statusCode = 400;
    throw error;
  }
  const existing = await Schema.findOne({ email: normalizedEmail });
  if (existing) {
    const error = new Error('User already exists.');
    error.statusCode = 400;
    throw error;
  }
  const rawPassword = generatePassword();
  const hashedPassword = await bcrypt.hash(rawPassword, 12);
  const newUser = new Schema({
    name: String(name).trim(),
    email: normalizedEmail,
    password: hashedPassword,
    role,
    schoolId,
    classId: role === 'student' ? classId : null,
    department: role === 'student' ? undefined : (body.department || role.toUpperCase()),
    departmentId: role === 'student' ? null : (body.departmentId || null),
    phone: body.phone || '',
    location: body.location || '',
    bio: body.bio || '',
    isActive: true,
    isVerified: true,
    authMethods: ['password'],
  });
  await newUser.save();
  let delivery = { status: 'sent', provider: 'brevo' };
  try {
    await sendSecurityEmail(
      normalizedEmail,
      'Welcome to SomeshaKakuma - Your Login Credentials',
      `Hello ${name},\n\nYour account has been created at your institution.\n\nLogin Details:\nEmail: ${normalizedEmail}\nPassword: ${rawPassword}\n\nPlease log in at http://localhost:5173/login to access your portal.\n\nIf you wish, you can change your password after logging in.`
    );
  } catch (emailError) {
    delivery = { status: 'failed', provider: 'brevo', error: emailError.message };
    console.error('[EMAIL FAILED] Could not send credentials to', normalizedEmail, emailError.message);
  }
  return {
    user: newUser,
    credentials: { loginEmail: normalizedEmail, password: rawPassword },
    delivery,
  };
}

function parseOptionalDate(value, label) {
  if (value === null || value === '') return null;
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00.000Z`)
    : null;
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    const error = new Error(`${label} must be a valid date.`);
    error.statusCode = 400;
    throw error;
  }
  return date;
}

// =========================================================
// Shared helpers for student subject resolution
// =========================================================
const resolveEnrolledSubjectIds = async (enrollment) => {
  if (!enrollment) return [];
  let ids = (enrollment.enrolledSubjectIds || []).map((id) => String(id));
  if (ids.length === 0 && (enrollment.enrolledClassSubjectIds || []).length) {
    const legacy = await ClassSubject.find({ _id: { $in: enrollment.enrolledClassSubjectIds } })
      .select('subjectId').lean();
    ids = legacy.map((l) => String(l.subjectId));
  }
  return ids;
};

const buildStudentSubjectsPayload = async (schoolId, student, enrollment) => {
  // 1. Resolve enrolled IDs (new field first, legacy fallback)
  const enrolledIds = await resolveEnrolledSubjectIds(enrollment);

  // 2. Auto-include compulsory subjects from the master list
  const compulsory = await Subject.find({ schoolId, isCompulsory: true }).select('_id').lean();
  const compulsoryIds = compulsory.map((s) => String(s._id));

  const unionSet = new Set([...enrolledIds, ...compulsoryIds]);
  const unionIds = Array.from(unionSet);

  if (unionIds.length === 0) return { subjects: [], availableSubjects: [] };

  // 3. Fetch subjects for the union
  const subjectDocs = await Subject.find({ _id: { $in: unionIds }, schoolId })
    .select('name code isCompulsory').lean();
  const subjectById = new Map(subjectDocs.map((s) => [String(s._id), s]));

  // 4. Fetch clusters for the student's class
  const studentClassId = student.classId?._id || student.classId;
  const classClusters = studentClassId
    ? await Cluster.find({ schoolId, classId: studentClassId }).populate('subjectIds', 'name').lean()
    : [];
  const findCluster = (sid) =>
    classClusters.find((c) =>
      (c.subjectIds || []).some((s) => String(s._id || s) === sid)
    ) || null;

  // 5. Build subject list
  const subjects = unionIds
    .map((sid) => {
      const subj = subjectById.get(sid);
      if (!subj) return null;
      const cluster = findCluster(sid);
      return {
        subjectId: subj._id,
        name: subj.name || 'Unknown',
        code: subj.code || '',
        isMandatory: Boolean(subj.isCompulsory),
        clusterId: cluster ? cluster._id : null,
        clusterName: cluster ? cluster.name : null,
      };
    })
    .filter(Boolean);

  subjects.sort((a, b) => {
    if (a.isMandatory !== b.isMandatory) return a.isMandatory ? -1 : 1;
    return (a.name || '').localeCompare(b.name || '');
  });

  // 6. Available (non-compulsory, non-enrolled) subjects for admin Add dropdown
  const enrolledSet = new Set(subjects.map((s) => String(s.subjectId)));
  const allOptional = await Subject.find({ schoolId, isCompulsory: false })
    .select('name code').lean();
  const availableSubjects = allOptional
    .filter((s) => !enrolledSet.has(String(s._id)))
    .map((s) => ({
      subjectId: s._id,
      name: s.name || 'Unknown',
      code: s.code || '',
      isMandatory: false,
    }))
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  return { subjects, availableSubjects };
};

// =========================================================
// Dashboard stats
// =========================================================
exports.getDashboardStats = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const totalStudents = await Schema.countDocuments({ schoolId, role: 'student' });
    const totalStaff = await Schema.countDocuments({ schoolId, role: { $ne: 'student' } });
    const activeStaff = await Schema.countDocuments({ schoolId, role: { $ne: 'student' }, isActive: true });
    res.status(200).json({
      students: totalStudents,
      staff: totalStaff,
      activeStaff,
      revenue: 'KES 0',
      attendance: '0%'
    });
  } catch (error) {
    respondError(res, error, 'Failed to load stats.', '[SCH-ADMIN STATS ERROR]');
  }
};

exports.getSchoolUsers = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const users = await Schema.find({ schoolId })
      .select('name email role isActive isVerified createdAt photoUrl avatar studentId classId streamId department departmentId isClassTeacher lastSeenAt lastVisitAt firstSeenAt totalTimeSeconds loginCount')
      .sort({ createdAt: -1 });
    res.status(200).json(users);
  } catch (error) {
    respondError(res, error, 'Failed to load users.', '[SCH-ADMIN USERS ERROR]');
  }
};

exports.createUser = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const result = await createStaffUser(schoolId, req.body || {});
    res.status(201).json({
      message: result.delivery.status === 'sent' ? 'User created and credentials emailed.' : 'User created, but credential email failed.',
      user: result.user,
      credentials: result.credentials,
      delivery: result.delivery,
    });
  } catch (error) {
    respondError(res, error, 'Failed to create user.', '[SCH-ADMIN CREATE USER ERROR]');
  }
};

exports.inviteSchoolAdmin = async (req, res) => {
  let invitedAdmin;
  try {
    if (req.user?.role !== 'sch-admin') {
      return res.status(403).json({ message: 'Only a school administrator can invite another school administrator.' });
    }

    const schoolId = getSchoolId(req);
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!name || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return res.status(400).json({ message: 'Enter a name and a valid email address.' });
    }
    if (await Schema.exists({ email })) {
      return res.status(409).json({ message: 'An account already exists for this email address.' });
    }

    const token = crypto.randomBytes(32).toString('hex');
    const invitationTokenHash = crypto.createHash('sha256').update(token).digest('hex');
    invitedAdmin = await Schema.create({
      name,
      email,
      role: 'sch-admin',
      schoolId,
      department: 'Administration',
      isActive: false,
      isVerified: false,
      authMethods: [],
      invitationTokenHash,
      invitationExpiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
    });

    const frontendUrl = String(process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
    const invitationUrl = `${frontendUrl}/accept-invite?token=${encodeURIComponent(token)}`;
    if (process.env.NODE_ENV !== 'test') {
      await sendSecurityEmail(
        email,
        'Set up your school administrator account',
        `Hello ${name},\n\n${req.user.name || 'A school administrator'} invited you to help manage this school on SomeshaKakuma. Use this one-time link within 48 hours to set your password:\n\n${invitationUrl}\n\nIf you did not expect this invitation, contact your school administrator.`
      );
    }

    return res.status(201).json({
      message: 'School administrator invitation sent.',
      admin: { id: String(invitedAdmin._id), name: invitedAdmin.name, email: invitedAdmin.email, role: invitedAdmin.role },
    });
  } catch (error) {
    if (invitedAdmin?._id) {
      try {
        await Schema.deleteOne({ _id: invitedAdmin._id });
      } catch (cleanupError) {
        console.error('[SCHOOL ADMIN INVITATION CLEANUP ERROR]', cleanupError);
      }
    }
    if (error?.code === 11000) return res.status(409).json({ message: 'An account already exists for this email address.' });
    respondError(res, error, 'Could not send the school administrator invitation.', '[SCHOOL ADMIN INVITATION ERROR]');
  }
};

exports.updateUserRole = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { id } = req.params;
    const { role } = req.body;
    const allowedRoles = ['student', 'instructor', 'finance', 'librarian', 'academic'];
    if (!allowedRoles.includes(role)) {
      return res.status(403).json({ message: 'Invalid role.' });
    }
    const user = await Schema.findOne({ _id: id, schoolId });
    if (!user) return res.status(404).json({ message: 'User not found in your school.' });
    user.role = role;
    user.sessionVersion += 1;
    await user.save();
    res.status(200).json({ message: 'Role updated.', user });
  } catch (error) {
    respondError(res, error, 'Failed to update role.', '[SCH-ADMIN UPDATE ROLE ERROR]');
  }
};

exports.toggleUserStatus = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const user = await Schema.findOne({ _id: req.params.id, schoolId });
    if (!user) return res.status(404).json({ message: 'User not found.' });
    user.isActive = !user.isActive;
    user.sessionVersion += 1;
    await user.save();
    res.status(200).json({ message: `User ${user.isActive ? 'activated' : 'deactivated'}.` });
  } catch (error) {
    respondError(res, error, 'Failed to update status.', '[SCH-ADMIN TOGGLE STATUS ERROR]');
  }
};

exports.deleteUser = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { id } = req.params;
    const user = await Schema.findOne({ _id: id, schoolId });
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (user.email === req.user.email) {
      return res.status(400).json({ message: 'You cannot delete your own account.' });
    }
    await Schema.findOneAndDelete({ _id: id, schoolId });
    res.status(200).json({ message: 'User completely deleted.' });
  } catch (error) {
    respondError(res, error, 'Failed to delete user.', '[SCH-ADMIN DELETE USER ERROR]');
  }
};

// =========================================================
// CREATE STUDENT — seeds enrolledSubjectIds from Subject.isCompulsory
// =========================================================
async function createStudentRecord(schoolId, body) {
  const schoolDoc = await School.findById(schoolId);
  if (!schoolDoc) {
    const error = new Error('School not found.');
    error.statusCode = 404;
    throw error;
  }
  const {
    name, admissionNumber, dateOfBirth, gender, nationality,
    classId, streamId, admissionDate,
    guardianName, guardianPhone, guardianEmail, guardianRelationship,
    studentPhone, personalEmail,
    medicalCondition, medicalRecommendation, photoUrl,
  } = body || {};
  if (!name || !admissionNumber || !classId || !streamId || !guardianName || !guardianPhone) {
    const error = new Error('Name, admission number, class, stream, guardian name and guardian phone are required.');
    error.statusCode = 400;
    throw error;
  }
  const dupAdmission = await Schema.findOne({
    schoolId, role: 'student', studentId: String(admissionNumber).trim(),
  });
  if (dupAdmission) {
    const error = new Error('Admission number already exists in this school.');
    error.statusCode = 400;
    throw error;
  }
  const parentClass = await Class.findOne({ _id: classId, schoolId });
  if (!parentClass) {
    const error = new Error('Class not found in your school.');
    error.statusCode = 400;
    throw error;
  }
  const stream = await ClassStream.findOne({ _id: streamId, classId, schoolId });
  if (!stream) {
    const error = new Error('Stream not found in the selected class.');
    error.statusCode = 400;
    throw error;
  }

  const nameSlug = sanitizeNameForUsername(name);
  const schoolDomain = (
    schoolDoc.emailDomain ||
    `${sanitizeCodeForSlug(schoolDoc.code)}.somesha.app`
  ).replace(/^@/, '').trim().toLowerCase();
  const baseUser = `${nameSlug}${String(admissionNumber).trim()}@${schoolDomain}`.toLowerCase();
  let loginEmail = baseUser;
  let suffix = 1;
  while (await Schema.findOne({ email: loginEmail })) {
    loginEmail = baseUser.replace('@', `${suffix}@`);
    suffix += 1;
    if (suffix > 99) {
      const error = new Error('Could not generate a unique username.');
      error.statusCode = 500;
      throw error;
    }
  }

  const invitationToken = crypto.randomBytes(32).toString('hex');
  const invitationExpiresAt = new Date(Date.now() + STUDENT_INVITATION_TTL_MS);
  const newStudent = new Schema({
    name: String(name).trim(),
    email: loginEmail,
    password: null,
    role: 'student',
    schoolId,
    classId,
    streamId,
    studentId: String(admissionNumber).trim(),
    dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null,
    gender: gender || null,
    nationality: nationality || '',
    studentPhone: studentPhone || '',
    personalEmail: personalEmail ? String(personalEmail).toLowerCase().trim() : '',
    guardianName: guardianName || '',
    guardianPhone: guardianPhone || '',
    guardianEmail: guardianEmail ? String(guardianEmail).toLowerCase().trim() : '',
    guardianRelationship: guardianRelationship || 'Guardian',
    admissionDate: admissionDate ? new Date(admissionDate) : new Date(),
    medicalCondition: medicalCondition || '',
    medicalRecommendation: medicalRecommendation || '',
    photoUrl: photoUrl || '',
    isActive: true,
    isVerified: true,
    authMethods: [],
    hasCompletedEnrollment: true,
    isSystemGeneratedEmail: true,
    invitationTokenHash: hashInvitationToken(invitationToken),
    invitationExpiresAt,
  });

  const compulsorySubjects = await Subject.find({ schoolId, isCompulsory: true })
    .select('_id').lean();
  const legacyMandatory = await ClassSubject.find({
    schoolId, classStreamId: streamId, isMandatory: true,
  }).select('_id').lean();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await newStudent.save({ session });
      await Enrollment.findOneAndUpdate(
        { studentId: newStudent._id },
        {
          $set: {
            schoolId, classId, streamId,
            enrolledSubjectIds: compulsorySubjects.map((s) => s._id),
            enrolledClassSubjectIds: legacyMandatory.map((m) => m._id),
            clusterChoices: [],
            status: 'complete',
          },
        },
        { upsert: true, returnDocument: 'after', session }
      );
    });
  } finally {
    await session.endSession();
  }

  const dispatchResults = await dispatchStudentInvitation(newStudent, schoolDoc, invitationToken);
  return {
    student: {
      id: newStudent._id,
      name: newStudent.name,
      admissionNumber: newStudent.studentId,
      loginEmail,
      class: parentClass.name,
      stream: stream.name,
      mandatorySubjectsAssigned: compulsorySubjects.length,
    },
    dispatch: dispatchResults,
  };
}

exports.createStudent = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const result = await createStudentRecord(schoolId, req.body || {});
    return res.status(201).json({
      message: 'Student enrolled. Password setup invitations dispatched.',
      ...result,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: 'Admission number or login email already exists.' });
    }
    return respondError(res, error, 'Failed to create student.', '[CREATE STUDENT ERROR]');
  }
};

function importType(value) {
  const normalized = String(value || 'student').toLowerCase();
  if (['student', 'students'].includes(normalized)) return 'student';
  if (['staff', 'user', 'users'].includes(normalized)) return 'staff';
  const error = new Error('Choose student or staff import.');
  error.statusCode = 400;
  throw error;
}

function parseMapping(value) {
  if (!value) return null;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch (_error) {
    const error = new Error('The field mapping is not valid JSON.');
    error.statusCode = 400;
    throw error;
  }
}

async function removeImportFile(file) {
  if (!file?.path) return;
  try {
    await fs.promises.unlink(file.path);
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('[STUDENT IMPORT CLEANUP ERROR]', error);
  }
}

function deliverySummary(dispatch = []) {
  if (!dispatch.length) return { status: 'none', channels: [] };
  const failed = dispatch.filter((item) => item.ok === false || item.status === 'failed');
  const queued = dispatch.some((item) => item.status === 'queued');
  const mocked = dispatch.some((item) => item.status === 'mocked' || item.mocked);
  return {
    status: failed.length
      ? (failed.length === dispatch.length ? 'failed' : 'partial')
      : (queued ? 'queued' : mocked ? 'mocked' : 'sent'),
    channels: dispatch,
  };
}

exports.previewUserImport = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!req.file) return res.status(400).json({ message: 'Upload an Excel (.xlsx) or CSV file.' });
    const type = importType(req.body?.type);
    const rows = await parseImportFile(req.file);
    const headers = headersFromRows(rows);
    if (!headers.length) return res.status(400).json({ message: 'The import file does not contain a header row.' });
    const suggestedMapping = suggestMapping(headers, type);
    const fields = fieldsForType(type);
    return res.json({
      type,
      rowCount: rows.length,
      headers,
      fields,
      suggestedMapping,
      previewRows: rows.slice(0, 10),
      limits: { maxRows: 5000, maxColumns: 100, maxCellCharacters: 5000 },
    });
  } catch (error) {
    const statusCode = error.statusCode || 400;
    if (statusCode >= 500) console.error('[STUDENT IMPORT PREVIEW ERROR]', error);
    return res.status(statusCode).json({
      message: statusCode < 500 ? error.message : 'Unable to read the import file.',
    });
  } finally {
    await removeImportFile(req.file);
  }
};

exports.importUsers = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!req.file) return res.status(400).json({ message: 'Upload an Excel (.xlsx) or CSV file.' });
    const type = importType(req.body?.type);
    const dryRun = String(req.body?.dryRun || 'false').toLowerCase() === 'true';
    const rows = await parseImportFile(req.file);
    const headers = headersFromRows(rows);
    const mapping = validateMapping(parseMapping(req.body?.mapping), headers, type);

    const [classes, streams] = type === 'student'
      ? await Promise.all([
        Class.find({ schoolId }).select('_id name').lean(),
        ClassStream.find({ schoolId }).select('_id name classId').lean(),
      ])
      : [[], []];
    const admissionNumbers = type === 'student'
      ? [...new Set(rows.map((row) => String(row.values[mapping.admissionNumber] || '').trim()).filter(Boolean))]
      : [];
    const emails = type === 'staff'
      ? [...new Set(rows.map((row) => String(row.values[mapping.email] || '').trim().toLowerCase()).filter(Boolean))]
      : [];
    const [existingAdmissions, existingEmails] = await Promise.all([
      admissionNumbers.length
        ? Schema.find({
          schoolId,
          role: 'student',
          studentId: { $in: admissionNumbers },
        }).select('studentId').lean()
        : [],
      emails.length
        ? Schema.find({ schoolId, email: { $in: emails } }).select('email').lean()
        : [],
    ]);
    const prepared = prepareImportRows({
      type,
      rows,
      mapping,
      classes,
      streams,
      existingAdmissionNumbers: new Set(existingAdmissions.map((item) => item.studentId)),
      existingEmails: new Set(existingEmails.map((item) => String(item.email).toLowerCase())),
    });
    const invalid = prepared.filter((row) => row.status === 'invalid');
    const valid = prepared.filter((row) => row.status === 'valid');
    const summary = {
      total: prepared.length,
      valid: valid.length,
      invalid: invalid.length,
      created: 0,
      failed: 0,
    };
    if (dryRun) {
      return res.json({
        dryRun: true,
        summary,
        results: prepared,
      });
    }

    const results = [...invalid];
    const staffCredentials = [];
    for (let index = 0; index < valid.length; index += 5) {
      const batch = valid.slice(index, index + 5);
      const batchResults = await Promise.all(batch.map(async (row) => {
        try {
          const result = type === 'student'
            ? await createStudentRecord(schoolId, row.payload)
            : await createStaffUser(schoolId, row.payload);
          const delivery = type === 'student'
            ? deliverySummary(result.dispatch)
            : result.delivery;
          if (type === 'staff') {
            staffCredentials.push({ rowNumber: row.rowNumber, ...result.credentials });
          }
          return {
            rowNumber: row.rowNumber,
            status: 'created',
            name: result.student?.name || result.user?.name,
            accountId: result.student ? String(result.student.id) : undefined,
            credentials: type === 'student'
              ? { loginEmail: result.student.loginEmail }
              : result.credentials,
            delivery,
          };
        } catch (error) {
          const message = error.code === 11000
            ? 'Admission number or email already exists.'
            : (error.statusCode ? error.message : 'Unable to create this account.');
          return {
            rowNumber: row.rowNumber,
            status: 'failed',
            errors: [message],
          };
        }
      }));
      results.push(...batchResults);
      summary.created += batchResults.filter((item) => item.status === 'created').length;
      summary.failed += batchResults.filter((item) => item.status === 'failed').length;
    }
    results.sort((left, right) => left.rowNumber - right.rowNumber);
    const statusCode = summary.created ? 201 : (valid.length ? 422 : 200);
    return res.status(statusCode).json({
      dryRun: false,
      summary,
      results,
      ...(type === 'staff' ? { credentials: staffCredentials } : {}),
    });
  } catch (error) {
    const statusCode = error.statusCode || 400;
    if (statusCode >= 500) console.error('[STUDENT IMPORT ERROR]', error);
    return res.status(statusCode).json({
      message: statusCode < 500 ? error.message : 'Unable to import users.',
    });
  } finally {
    await removeImportFile(req.file);
  }
};

exports.resendStudentInvitation = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const student = await Schema.findOne({
      _id: req.params.id, schoolId, role: 'student',
    });
    if (!student) return res.status(404).json({ message: 'Student not found.' });
    const schoolDoc = await School.findOne({ _id: schoolId }).select('name').lean();
    if (!schoolDoc) return res.status(404).json({ message: 'School not found.' });
    const dispatchResults = await issueStudentInvitation(student, schoolDoc);

    return res.status(200).json({
      message: 'A new one-time password setup link was sent to the available contact channels.',
      delivery: deliverySummary(dispatchResults),
    });
  } catch (error) {
    respondError(res, error, 'Failed to resend the student setup link.', '[RESEND STUDENT INVITATION ERROR]');
  }
};

exports.updateUser = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const user = await Schema.findOne({ _id: req.params.id, schoolId });
    if (!user) return res.status(404).json({ message: 'User not found.' });

    const {
      name, email, role,
      classId, streamId, admissionNumber,
      guardianName, guardianPhone, guardianEmail, guardianRelationship,
      dateOfBirth, admissionDate, gender, nationality,
      studentPhone, personalEmail,
      medicalCondition, medicalRecommendation,
      departmentId, isActive,
      isClassTeacher, classTeacherStreamId,
      photoUrl,
    } = req.body || {};
    const parsedDateOfBirth = dateOfBirth === undefined
      ? undefined
      : parseOptionalDate(dateOfBirth, 'Date of birth');
    const parsedAdmissionDate = admissionDate === undefined
      ? undefined
      : parseOptionalDate(admissionDate, 'Admission date');

    if (email && email !== user.email) {
      const emailLower = String(email).toLowerCase().trim();
      const dup = await Schema.findOne({ email: emailLower, _id: { $ne: user._id } });
      if (dup) return res.status(400).json({ message: 'Email already in use.' });
      user.email = emailLower;
    }
    if (name !== undefined) user.name = String(name).trim();
    if (photoUrl !== undefined && String(photoUrl || '').trim() !== String(user.photoUrl || '').trim()) {
      const nextPhotoUrl = String(photoUrl || '').trim();
      if (nextPhotoUrl) {
        let parsedPhoto;
        try {
          parsedPhoto = new URL(nextPhotoUrl);
        } catch (_error) {
          return res.status(400).json({ message: 'Upload a valid profile photo before saving.' });
        }
        const backendOrigin = new URL(
          process.env.BACKEND_URL || `${req.protocol}://${req.get('host')}`
        ).origin;
        const requestOrigin = `${req.protocol}://${req.get('host')}`;
        const expectedPath = `/uploads/profile_pic/${schoolId}/`;
        if (
          !['http:', 'https:'].includes(parsedPhoto.protocol)
          || ![backendOrigin, requestOrigin].includes(parsedPhoto.origin)
          || !parsedPhoto.pathname.startsWith(expectedPath)
        ) {
          return res.status(400).json({ message: 'Profile photos must be uploaded to this school account.' });
        }
      }
      user.photoUrl = nextPhotoUrl;
      user.avatar = nextPhotoUrl;
    }

    if (role && role !== user.role) {
      const allowedRoles = ['student', 'instructor', 'finance', 'librarian', 'academic'];
      if (!allowedRoles.includes(role)) {
        return res.status(403).json({ message: 'You cannot assign this role.' });
      }
      user.role = role;
      user.sessionVersion = Number(user.sessionVersion || 0) + 1;
    }

    if (user.role === 'student') {
      const nextClassId = classId !== undefined ? (classId || null) : user.classId;
      const nextStreamId = streamId !== undefined ? (streamId || null) : user.streamId;
      if (nextClassId && !(await Class.findOne({ _id: nextClassId, schoolId }).select('_id'))) {
        return res.status(400).json({ message: 'Class not found in your school.' });
      }
      if (nextStreamId && !(await ClassStream.findOne({
        _id: nextStreamId,
        classId: nextClassId,
        schoolId,
      }).select('_id'))) {
        return res.status(400).json({ message: 'Stream not found in the selected class.' });
      }
      if (classId !== undefined) user.classId = nextClassId;
      if (streamId !== undefined) user.streamId = nextStreamId;
      if (admissionNumber !== undefined) {
        const dupAdm = await Schema.findOne({
          schoolId, role: 'student', studentId: String(admissionNumber).trim(),
          _id: { $ne: user._id },
        });
        if (dupAdm) return res.status(400).json({ message: 'Admission number already exists.' });
        user.studentId = String(admissionNumber).trim();
      }
      if (guardianName !== undefined) user.guardianName = guardianName;
      if (guardianPhone !== undefined) user.guardianPhone = guardianPhone;
      if (guardianEmail !== undefined) user.guardianEmail = String(guardianEmail || '').toLowerCase().trim();
      if (guardianRelationship !== undefined) user.guardianRelationship = guardianRelationship;
      if (dateOfBirth !== undefined) user.dateOfBirth = parsedDateOfBirth;
      if (admissionDate !== undefined) user.admissionDate = parsedAdmissionDate;
      if (gender !== undefined) user.gender = gender || null;
      if (nationality !== undefined) user.nationality = nationality;
      if (studentPhone !== undefined) user.studentPhone = studentPhone;
      if (personalEmail !== undefined) user.personalEmail = String(personalEmail || '').toLowerCase().trim();
      if (medicalCondition !== undefined) user.medicalCondition = medicalCondition;
      if (medicalRecommendation !== undefined) user.medicalRecommendation = medicalRecommendation;
    }

    if (user.role !== 'student') {
      if (departmentId !== undefined) {
        if (departmentId) {
          const dept = await Department.findOne({ _id: departmentId, schoolId });
          if (!dept) return res.status(400).json({ message: 'Department not found.' });
          user.departmentId = dept._id;
          user.department = dept.name;
        } else {
          user.departmentId = null;
        }
      }

      if (isClassTeacher !== undefined) {
        if (isClassTeacher && classTeacherStreamId) {
          const stream = await ClassStream.findOne({ _id: classTeacherStreamId, schoolId })
            .populate('classId', 'name');
          if (!stream) return res.status(400).json({ message: 'Stream not found for class teacher.' });
          user.isClassTeacher = true;
          user.classTeacherStreamId = stream._id;
          user.classTeacherClassId = stream.classId?._id || stream.classId;
        } else {
          user.isClassTeacher = false;
          user.classTeacherStreamId = null;
          user.classTeacherClassId = null;
        }
      }
    }

    if (typeof isActive === 'boolean') user.isActive = isActive;

    await user.save();

    res.status(200).json({
      message: 'User updated successfully.',
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
      },
    });
  } catch (error) {
    respondError(res, error, 'Failed to update user.', '[UPDATE USER ERROR]');
  }
};

exports.getUserProfile = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const user = await Schema.findOne({ _id: req.params.id, schoolId })
      .populate('departmentId', 'name')
      .populate('classTeacherClassId', 'name')
      .populate('classTeacherStreamId', 'name')
      .lean();
    if (!user) return res.status(404).json({ message: 'User not found.' });

    const safe = {
      id: user._id, name: user.name, email: user.email, role: user.role,
      department: user.departmentId?.name || user.department || '',
      departmentId: user.departmentId?._id || null,
      avatar: user.avatar, photoUrl: user.photoUrl,
      isActive: user.isActive, isVerified: user.isVerified, createdAt: user.createdAt,
      isClassTeacher: Boolean(user.isClassTeacher),
      firstSeenAt: user.firstSeenAt || null,
      lastVisitAt: user.lastVisitAt || null,
      lastSeenAt: user.lastSeenAt || null,
      totalTimeSeconds: Number(user.totalTimeSeconds || 0),
      loginCount: Number(user.loginCount || 0),
      classTeacher: user.classTeacherStreamId && user.classTeacherClassId ? {
        classId: user.classTeacherClassId._id,
        className: user.classTeacherClassId.name,
        streamId: user.classTeacherStreamId._id,
        streamName: user.classTeacherStreamId.name,
      } : null,
    };
    res.status(200).json({ user: safe });
  } catch (error) {
    respondError(res, error, 'Failed to load profile.', '[GET USER PROFILE ERROR]');
  }
};

exports.getStudentProfile = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const student = await Schema.findOne({
      _id: req.params.id, schoolId, role: 'student',
    })
      .populate('classId', 'name')
      .populate('streamId', 'name')
      .lean();

    if (!student) return res.status(404).json({ message: 'Student not found.' });

    const school = student.schoolId
      ? await School.findById(student.schoolId).select('name code').lean()
      : null;

    const enrollment = await Enrollment.findOne({ studentId: student._id }).lean();
    const { subjects, availableSubjects } = await buildStudentSubjectsPayload(schoolId, student, enrollment);

    const safe = {
      name: student.name || '',
      email: student.email || '',
      admissionNumber: student.studentId || '',
      dateOfBirth: student.dateOfBirth || null,
      gender: student.gender || '',
      nationality: student.nationality || '',
      photoUrl: student.photoUrl || '',
      studentPhone: student.studentPhone || '',
      personalEmail: student.personalEmail || '',
      guardianName: student.guardianName || '',
      guardianPhone: student.guardianPhone || '',
      guardianEmail: student.guardianEmail || '',
      guardianRelationship: student.guardianRelationship || '',
      admissionDate: student.admissionDate || null,
      medicalCondition: student.medicalCondition || '',
      medicalRecommendation: student.medicalRecommendation || '',
      class: student.classId?.name || null,
      classId: student.classId?._id || null,
      stream: student.streamId?.name || null,
      streamId: student.streamId?._id || null,
      school: school ? { name: school.name, code: school.code } : null,
      isActive: Boolean(student.isActive),
      isVerified: Boolean(student.isVerified),
      createdAt: student.createdAt,
      firstSeenAt: student.firstSeenAt || null,
      lastVisitAt: student.lastVisitAt || null,
      lastSeenAt: student.lastSeenAt || null,
      totalTimeSeconds: Number(student.totalTimeSeconds || 0),
      loginCount: Number(student.loginCount || 0),
      subjects,
      availableSubjects,
    };

    res.status(200).json({ student: safe });
  } catch (error) {
    respondError(res, error, 'Failed to load student profile.', '[GET STUDENT PROFILE ERROR]');
  }
};

exports.getInstructorProfile = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructor = await Schema.findOne({
      _id: req.params.id, schoolId, role: { $in: ['instructor', 'tutor'] },
    })
      .populate('departmentId', 'name')
      .populate('classTeacherClassId', 'name')
      .populate('classTeacherStreamId', 'name')
      .lean();
    if (!instructor) return res.status(404).json({ message: 'Instructor not found.' });

    const teachingAssignments = await ClassSubject.find({
      schoolId, instructorId: instructor._id,
    })
      .populate({
        path: 'classStreamId',
        populate: { path: 'classId', select: 'name' },
      })
      .populate('subjectId', 'name code')
      .lean();

    const teachings = teachingAssignments.map((t) => ({
      classSubjectId: t._id,
      classStreamId: t.classStreamId?._id,
      className: t.classStreamId?.classId?.name || null,
      streamName: t.classStreamId?.name || null,
      subjectId: t.subjectId?._id,
      subjectName: t.subjectId?.name || 'Unknown',
      subjectCode: t.subjectId?.code || '',
      isMandatory: Boolean(t.isMandatory),
    }));

    const safe = {
      id: instructor._id,
      name: instructor.name || '',
      email: instructor.email || '',
      department: instructor.departmentId?.name || instructor.department || '',
      departmentId: instructor.departmentId?._id || null,
      photoUrl: instructor.photoUrl || '',
      avatar: instructor.avatar || '',
      isActive: Boolean(instructor.isActive),
      isVerified: Boolean(instructor.isVerified),
      createdAt: instructor.createdAt,
      isClassTeacher: Boolean(instructor.isClassTeacher),
      firstSeenAt: instructor.firstSeenAt || null,
      lastVisitAt: instructor.lastVisitAt || null,
      lastSeenAt: instructor.lastSeenAt || null,
      totalTimeSeconds: Number(instructor.totalTimeSeconds || 0),
      loginCount: Number(instructor.loginCount || 0),
      classTeacher: instructor.classTeacherStreamId && instructor.classTeacherClassId ? {
        classId: instructor.classTeacherClassId._id,
        className: instructor.classTeacherClassId.name,
        streamId: instructor.classTeacherStreamId._id,
        streamName: instructor.classTeacherStreamId.name,
      } : null,
      teachings,
    };

    res.status(200).json({ instructor: safe });
  } catch (error) {
    respondError(res, error, 'Failed to load instructor profile.', '[GET INSTRUCTOR PROFILE ERROR]');
  }
};

exports.assignInstructorTeaching = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructor = await Schema.findOne({
      _id: req.params.id, schoolId, role: { $in: ['instructor', 'tutor'] },
    });
    if (!instructor) return res.status(404).json({ message: 'Instructor not found.' });

    const { streamId, subjectId } = req.body || {};
    if (!streamId || !subjectId) {
      return res.status(400).json({ message: 'streamId and subjectId are required.' });
    }

    const stream = await ClassStream.findOne({ _id: streamId, schoolId });
    if (!stream) return res.status(400).json({ message: 'Stream not found.' });

    let cs = await ClassSubject.findOne({ schoolId, classStreamId: streamId, subjectId });
    if (cs) {
      cs.instructorId = instructor._id;
      await cs.save();
    } else {
      cs = await ClassSubject.create({
        schoolId, classStreamId: streamId, subjectId,
        instructorId: instructor._id, isMandatory: false,
      });
    }

    res.status(200).json({ message: 'Instructor assigned to subject.', classSubjectId: cs._id });
  } catch (error) {
    respondError(res, error, 'Failed to assign instructor.', '[ASSIGN INSTRUCTOR TEACHING ERROR]');
  }
};

exports.unassignInstructorTeaching = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructor = await Schema.findOne({
      _id: req.params.id, schoolId, role: { $in: ['instructor', 'tutor'] },
    });
    if (!instructor) return res.status(404).json({ message: 'Instructor not found.' });

    const cs = await ClassSubject.findOne({
      _id: req.params.classSubjectId, schoolId, instructorId: instructor._id,
    });
    if (!cs) return res.status(404).json({ message: 'Assignment not found.' });

    cs.instructorId = null;
    await cs.save();

    res.status(200).json({ message: 'Instructor unassigned from subject.' });
  } catch (error) {
    respondError(res, error, 'Failed to unassign instructor.', '[UNASSIGN INSTRUCTOR TEACHING ERROR]');
  }
};

// =========================================================
// UPDATE STUDENT SUBJECTS — subject-based (Subject._id), cluster-aware
// =========================================================
exports.updateStudentSubjects = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const student = await Schema.findOne({ _id: req.params.id, schoolId, role: 'student' });
    if (!student) return res.status(404).json({ message: 'Student not found.' });

    const {
      addSubjectId, removeSubjectId,
      addClassSubjectId, removeClassSubjectId, // legacy
    } = req.body || {};

    if (!addSubjectId && !removeSubjectId && !addClassSubjectId && !removeClassSubjectId) {
      return res.status(400).json({ message: 'Provide addSubjectId or removeSubjectId.' });
    }

    // Resolve legacy class-subject keys → Subject._id
    let resolvedAddId = addSubjectId;
    let resolvedRemoveId = removeSubjectId;

    if (!resolvedAddId && addClassSubjectId) {
      const cs = await ClassSubject.findOne({ _id: addClassSubjectId, schoolId }).select('subjectId').lean();
      if (cs) resolvedAddId = String(cs.subjectId);
    }
    if (!resolvedRemoveId && removeClassSubjectId) {
      const cs = await ClassSubject.findOne({ _id: removeClassSubjectId, schoolId }).select('subjectId').lean();
      if (cs) resolvedRemoveId = String(cs.subjectId);
    }

    // Load or create enrollment
    let enrollment = await Enrollment.findOne({ studentId: student._id });
    if (!enrollment) {
      enrollment = new Enrollment({
        schoolId,
        studentId: student._id,
        classId: student.classId,
        streamId: student.streamId,
        enrolledSubjectIds: [],
        enrolledClassSubjectIds: [],
        clusterChoices: [],
        status: 'complete',
      });
    }

    // Current subject IDs (new field first, legacy fallback)
    let currentSubjectIds = await resolveEnrolledSubjectIds(enrollment);

    // Fetch class clusters once
    const studentClassId = student.classId ? String(student.classId) : null;
    const classClusters = studentClassId
      ? await Cluster.find({ schoolId, classId: student.classId }).populate('subjectIds', 'name').lean()
      : [];
    const findCluster = (sid) =>
      classClusters.find((c) => (c.subjectIds || []).some((s) => String(s._id || s) === sid)) || null;
    const countInCluster = (subjectIds, cluster) => {
      const clusterSubjectIds = new Set((cluster.subjectIds || []).map((s) => String(s._id || s)));
      return subjectIds.filter((id) => clusterSubjectIds.has(id)).length;
    };

    // ---------- ADD ----------
    if (resolvedAddId) {
      const subject = await Subject.findOne({ _id: resolvedAddId, schoolId });
      if (!subject) return res.status(400).json({ message: 'Subject not found.' });
      if (subject.isCompulsory) {
        return res.status(400).json({ message: 'Compulsory subjects are automatically enrolled and cannot be added manually.' });
      }
      if (currentSubjectIds.includes(String(subject._id))) {
        return res.status(400).json({ message: 'Subject already enrolled.' });
      }
      const cluster = findCluster(String(subject._id));
      if (cluster) {
        const max = Number(cluster.maxSelections) || 1;
        const count = countInCluster(currentSubjectIds, cluster);
        if (count >= max) {
          return res.status(400).json({ message: `Cluster "${cluster.name}" allows a maximum of ${max} subject${max > 1 ? 's' : ''}.` });
        }
      }
      currentSubjectIds.push(String(subject._id));

      // Sync legacy ClassSubject for the student's stream if one exists
      const legacyCs = await ClassSubject.findOne({
        schoolId, classStreamId: student.streamId, subjectId: subject._id,
      }).select('_id').lean();
      if (legacyCs) {
        const legacyIds = new Set((enrollment.enrolledClassSubjectIds || []).map(String));
        legacyIds.add(String(legacyCs._id));
        enrollment.enrolledClassSubjectIds = Array.from(legacyIds);
      }
    }

    // ---------- REMOVE ----------
    if (resolvedRemoveId) {
      const subject = await Subject.findOne({ _id: resolvedRemoveId, schoolId });
      if (!subject) return res.status(400).json({ message: 'Subject not found.' });
      if (subject.isCompulsory) {
        return res.status(400).json({ message: 'Cannot remove a compulsory subject.' });
      }
      if (!currentSubjectIds.includes(String(subject._id))) {
        return res.status(400).json({ message: 'Subject is not enrolled.' });
      }
      const cluster = findCluster(String(subject._id));
      if (cluster) {
        const min = Number(cluster.minSelections) || 1;
        const count = countInCluster(currentSubjectIds, cluster);
        if (count - 1 < min) {
          return res.status(400).json({ message: `Cluster "${cluster.name}" requires a minimum of ${min} subject${min > 1 ? 's' : ''}.` });
        }
      }
      currentSubjectIds = currentSubjectIds.filter((id) => id !== String(subject._id));

      // Remove legacy ClassSubject entry
      const legacyCs = await ClassSubject.findOne({
        schoolId, classStreamId: student.streamId, subjectId: subject._id,
      }).select('_id').lean();
      if (legacyCs) {
        enrollment.enrolledClassSubjectIds = (enrollment.enrolledClassSubjectIds || [])
          .filter((id) => String(id) !== String(legacyCs._id));
      }
    }

    // Auto-apply compulsory subjects (always) — sync BOTH new and legacy fields
    const compulsory = await Subject.find({ schoolId, isCompulsory: true }).select('_id').lean();
    const compulsoryIds = compulsory.map((s) => String(s._id));
    const finalSet = new Set([...currentSubjectIds, ...compulsoryIds]);
    enrollment.enrolledSubjectIds = Array.from(finalSet);

    // ✨ FIX: re-sync legacy enrolledClassSubjectIds for compulsory subjects in this stream
    if (compulsoryIds.length > 0 && student.streamId) {
      const compulsoryCS = await ClassSubject.find({
        schoolId,
        classStreamId: student.streamId,
        subjectId: { $in: compulsoryIds },
      }).select('_id').lean();
      const legacySet = new Set((enrollment.enrolledClassSubjectIds || []).map(String));
      compulsoryCS.forEach((cs) => legacySet.add(String(cs._id)));
      enrollment.enrolledClassSubjectIds = Array.from(legacySet);
    }

    // Rebuild clusterChoices
    const newClusterChoices = [];
    for (const sid of enrollment.enrolledSubjectIds.map(String)) {
      const cluster = findCluster(sid);
      if (cluster) {
        newClusterChoices.push({ clusterId: cluster._id, subjectId: sid });
      }
    }
    enrollment.clusterChoices = newClusterChoices;

    await enrollment.save();
    res.status(200).json({ message: 'Subjects updated.' });
  } catch (error) {
    respondError(res, error, 'Failed to update subjects.', '[UPDATE STUDENT SUBJECTS ERROR]');
  }
};