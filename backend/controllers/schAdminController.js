const mongoose = require('mongoose');
const Schema = require('../models/Schema');
const School = require('../models/School');
const Class = require('../models/Class');
const ClassStream = require('../models/ClassStream');
const ClassSubject = require('../models/ClassSubject');
const Subject = require('../models/Subject');
const Cluster = require('../models/Cluster');
const Enrollment = require('../models/Enrollment');
const Department = require('../models/Department');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { sendSecurityEmail } = require('../utils/sendEmail');
const { sendSMS } = require('../utils/sendSMS');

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

function generateStrongPassword() {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*';
  const pick = (s) => s[Math.floor(Math.random() * s.length)];
  const parts = [pick(upper), pick(upper), pick(lower), pick(lower), pick(digits), pick(digits), pick(symbols)];
  const all = upper + lower + digits + symbols;
  while (parts.length < 12) parts.push(pick(all));
  for (let i = parts.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [parts[i], parts[j]] = [parts[j], parts[i]];
  }
  return parts.join('');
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
      .select('name email role isActive isVerified createdAt')
      .sort({ createdAt: -1 });
    res.status(200).json(users);
  } catch (error) {
    respondError(res, error, 'Failed to load users.', '[SCH-ADMIN USERS ERROR]');
  }
};

exports.createUser = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { name, email, role, classId } = req.body;
    const allowedRoles = ['student', 'instructor', 'finance', 'librarian', 'academic'];
    if (!allowedRoles.includes(role)) {
      return res.status(403).json({ message: 'You cannot assign this role.' });
    }
    const existing = await Schema.findOne({ email: email.toLowerCase().trim() });
    if (existing) return res.status(400).json({ message: 'User already exists.' });
    const rawPassword = generatePassword();
    const hashedPassword = await bcrypt.hash(rawPassword, 12);
    const newUser = new Schema({
      name,
      email: email.toLowerCase().trim(),
      password: hashedPassword,
      role,
      schoolId,
      classId: role === 'student' ? classId : null,
      department: role === 'student' ? undefined : (req.body.department || role.toUpperCase()),
      departmentId: role === 'student' ? null : (req.body.departmentId || null),
      isActive: true,
      isVerified: true,
      authMethods: ['password'],
    });
    await newUser.save();
    try {
      await sendSecurityEmail(
        email,
        'Welcome to SomeshaKakuma - Your Login Credentials',
        `Hello ${name},\n\nYour account has been created at your institution.\n\nLogin Details:\nEmail: ${email}\nPassword: ${rawPassword}\n\nPlease log in at http://localhost:5173/login to access your portal.\n\nIf you wish, you can change your password after logging in.`
      );
    } catch (emailErr) {
      console.error('[EMAIL FAILED] Could not send credentials to', email, emailErr.message);
    }
    res.status(201).json({ message: 'User created and credentials emailed.', user: newUser });
  } catch (error) {
    respondError(res, error, 'Failed to create user.', '[SCH-ADMIN CREATE USER ERROR]');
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
// CREATE STUDENT — now seeds enrolledSubjectIds from Subject.isCompulsory
// =========================================================
exports.createStudent = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const schoolDoc = await School.findById(schoolId);
    if (!schoolDoc) return res.status(404).json({ message: 'School not found.' });

    const {
      name, admissionNumber, dateOfBirth, gender, nationality,
      classId, streamId, admissionDate,
      guardianName, guardianPhone, guardianEmail, guardianRelationship,
      studentPhone, personalEmail,
      medicalCondition, medicalRecommendation, photoUrl,
    } = req.body || {};

    if (!name || !admissionNumber || !classId || !streamId || !guardianName || !guardianPhone) {
      return res.status(400).json({
        message: 'Name, admission number, class, stream, guardian name and guardian phone are required.',
      });
    }

    const dupAdmission = await Schema.findOne({
      schoolId, role: 'student', studentId: String(admissionNumber).trim(),
    });
    if (dupAdmission) {
      return res.status(400).json({ message: 'Admission number already exists in this school.' });
    }

    const parentClass = await Class.findOne({ _id: classId, schoolId });
    if (!parentClass) return res.status(400).json({ message: 'Class not found in your school.' });

    const stream = await ClassStream.findOne({ _id: streamId, classId, schoolId });
    if (!stream) return res.status(400).json({ message: 'Stream not found in the selected class.' });

    const nameSlug = sanitizeNameForUsername(name);
    const schoolDomain = (
      schoolDoc.emailDomain ||
      `${sanitizeCodeForSlug(schoolDoc.code)}.somesha.app`
    ).replace(/^@/, '').trim().toLowerCase();
    const baseUser = `${nameSlug}${String(admissionNumber).trim()}@${schoolDomain}`;
    let loginEmail = baseUser;
    let suffix = 1;
    while (await Schema.findOne({ email: loginEmail })) {
      loginEmail = baseUser.replace('@', `${suffix}@`);
      suffix += 1;
      if (suffix > 99) {
        return res.status(500).json({ message: 'Could not generate a unique username.' });
      }
    }

    const rawPassword = generateStrongPassword();
    const hashedPassword = await bcrypt.hash(rawPassword, 12);

    const newStudent = new Schema({
      name: String(name).trim(),
      email: loginEmail,
      password: hashedPassword,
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
      authMethods: ['password'],
      hasCompletedEnrollment: true,
      isSystemGeneratedEmail: true,
    });
    await newStudent.save();

    // Seed initial enrollment (compulsory subjects from Subject.isCompulsory)
    let mandatoryCount = 0;
    try {
      const compulsorySubjects = await Subject.find({ schoolId, isCompulsory: true })
        .select('_id').lean();
      const legacyMandatory = await ClassSubject.find({
        schoolId, classStreamId: streamId, isMandatory: true,
      }).select('_id').lean();
      mandatoryCount = compulsorySubjects.length;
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
        { upsert: true, new: true }
      );
    } catch (enrollErr) {
      console.warn('[STUDENT ENROLLMENT WARN]', enrollErr.message);
    }

    const credLines = `Login: ${loginEmail}\nPassword: ${rawPassword}`;
    const smsBody = `SOMESHAKAKUMA: ${name}. User: ${loginEmail} Pass: ${rawPassword}`;
    const emailBody =
      `Dear ${guardianName},\n\n` +
      `${name} has been enrolled at ${schoolDoc.name}.\n\n` +
      `${credLines}\n\n` +
      `Class: ${parentClass.name} ${stream.name}\n` +
      `Admission No: ${admissionNumber}\n\n` +
      `Please have the student log in and change their password after first login.\n\n` +
      `— SomeshaKakuma`;

    const dispatch = [];
    if (guardianPhone) {
      dispatch.push(sendSMS(guardianPhone, smsBody).then((r) => ({ channel: 'guardian-sms', ...r })));
    }
    if (studentPhone) {
      dispatch.push(sendSMS(studentPhone, smsBody).then((r) => ({ channel: 'student-sms', ...r })));
    }
    if (process.env.NODE_ENV !== 'test') {
      if (personalEmail) {
        dispatch.push(
          sendSecurityEmail(personalEmail, `Your SomeshaKakuma login — ${name}`, emailBody)
            .then(() => ({ channel: 'student-email', ok: true }))
            .catch(() => ({ channel: 'student-email', ok: false }))
        );
      }
      if (guardianEmail) {
        dispatch.push(
          sendSecurityEmail(guardianEmail, `Your child's SomeshaKakuma login — ${name}`, emailBody)
            .then(() => ({ channel: 'guardian-email', ok: true }))
            .catch(() => ({ channel: 'guardian-email', ok: false }))
        );
      }
    }
    const dispatchResults = await Promise.all(dispatch);

    return res.status(201).json({
      message: 'Student enrolled. Credentials dispatched.',
      student: {
        id: newStudent._id,
        name: newStudent.name,
        admissionNumber: newStudent.studentId,
        loginEmail,
        class: parentClass.name,
        stream: stream.name,
        mandatorySubjectsAssigned: mandatoryCount,
      },
      credentials: { loginEmail, password: rawPassword },
      dispatch: dispatchResults,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: 'Admission number or login email already exists.' });
    }
    if (error?.statusCode) {
      return respondError(res, error, 'Failed to create student.', '[CREATE STUDENT ERROR]');
    }
    console.error('[CREATE STUDENT ERROR]', error.message);
    return res.status(500).json({ message: 'Failed to create student.', detail: error.message });
  }
};

exports.resetStudentPassword = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const student = await Schema.findOne({
      _id: req.params.id, schoolId, role: 'student',
    });
    if (!student) return res.status(404).json({ message: 'Student not found.' });

    const rawPassword = generateStrongPassword();
    student.password = await bcrypt.hash(rawPassword, 12);
    student.sessionVersion = Number(student.sessionVersion || 0) + 1;
    await student.save();

    const loginEmail = student.email;
    const credLines = `Login: ${loginEmail}\nPassword: ${rawPassword}`;
    const smsBody = `SOMESHAKAKUMA: ${student.name}. User: ${loginEmail} Pass: ${rawPassword}`;
    const emailBody =
      `Hello ${student.name},\n\n` +
      `Your SomeshaKakuma login credentials have been re-issued.\n\n` +
      `${credLines}\n\n` +
      `Please log in and change your password after first login.\n\n` +
      `— SomeshaKakuma`;

    const dispatch = [];
    if (student.guardianPhone) {
      dispatch.push(sendSMS(student.guardianPhone, smsBody).then((r) => ({ channel: 'guardian-sms', ...r })));
    }
    if (student.studentPhone) {
      dispatch.push(sendSMS(student.studentPhone, smsBody).then((r) => ({ channel: 'student-sms', ...r })));
    }
    if (process.env.NODE_ENV !== 'test') {
      if (student.personalEmail) {
        dispatch.push(
          sendSecurityEmail(student.personalEmail, `Your SomeshaKakuma login — ${student.name}`, emailBody)
            .then(() => ({ channel: 'student-email', ok: true }))
            .catch(() => ({ channel: 'student-email', ok: false }))
        );
      }
      if (student.guardianEmail) {
        dispatch.push(
          sendSecurityEmail(student.guardianEmail, `Your child's SomeshaKakuma login — ${student.name}`, emailBody)
            .then(() => ({ channel: 'guardian-email', ok: true }))
            .catch(() => ({ channel: 'guardian-email', ok: false }))
        );
      }
    }

    const dispatchResults = await Promise.all(dispatch);

    return res.status(200).json({
      message: 'Credentials re-issued. Dispatched to all available channels.',
      credentials: { loginEmail, password: rawPassword },
      dispatch: dispatchResults,
    });
  } catch (error) {
    respondError(res, error, 'Failed to reset password.', '[RESET STUDENT PASSWORD ERROR]');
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
      dateOfBirth, gender, nationality,
      studentPhone, personalEmail,
      medicalCondition, medicalRecommendation,
      departmentId, isActive,
      isClassTeacher, classTeacherStreamId,
      photoUrl,
    } = req.body || {};

    if (email && email !== user.email) {
      const emailLower = String(email).toLowerCase().trim();
      const dup = await Schema.findOne({ email: emailLower, _id: { $ne: user._id } });
      if (dup) return res.status(400).json({ message: 'Email already in use.' });
      user.email = emailLower;
    }
    if (name !== undefined) user.name = String(name).trim();
    if (photoUrl !== undefined) user.photoUrl = String(photoUrl || '').trim();

    if (role && role !== user.role) {
      const allowedRoles = ['student', 'instructor', 'finance', 'librarian', 'academic'];
      if (!allowedRoles.includes(role)) {
        return res.status(403).json({ message: 'You cannot assign this role.' });
      }
      user.role = role;
      user.sessionVersion = Number(user.sessionVersion || 0) + 1;
    }

    if (user.role === 'student') {
      if (classId !== undefined) user.classId = classId || null;
      if (streamId !== undefined) user.streamId = streamId || null;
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
      if (dateOfBirth !== undefined) user.dateOfBirth = dateOfBirth ? new Date(dateOfBirth) : null;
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

// =========================================================
// GET STUDENT PROFILE — returns subjects in new shape
// Each subject: { subjectId, name, code, isMandatory, clusterId, clusterName }
// Auto-includes compulsory subjects from Subject.isCompulsory.
// =========================================================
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
// Accepts: { addSubjectId } | { removeSubjectId }
// Legacy fallback: { addClassSubjectId } | { removeClassSubjectId }
// Rules:
//  - Compulsory subjects (Subject.isCompulsory) are auto-enrolled and cannot be manually added/removed.
//  - Cluster min/max enforced on the student's class clusters.
//  - Compulsory subjects are re-applied to the enrollment on every mutation.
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

    // Auto-apply compulsory subjects (always)
    const compulsory = await Subject.find({ schoolId, isCompulsory: true }).select('_id').lean();
    const finalSet = new Set([...currentSubjectIds, ...compulsory.map((s) => String(s._id))]);
    enrollment.enrolledSubjectIds = Array.from(finalSet);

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