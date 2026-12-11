const Schema = require('../models/Schema');
const School = require('../models/School');
const Class = require('../models/Class');                   // NEW
const ClassStream = require('../models/ClassStream');       // NEW
const ClassSubject = require('../models/ClassSubject');     // NEW
const Enrollment = require('../models/Enrollment');         // NEW
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const { sendSecurityEmail } = require('../utils/sendEmail'); // <-- NEW IMPORT
const { sendSMS } = require('../utils/sendSMS');             // NEW

// Helper to ensure the user has a schoolId
const getSchoolId = (req) => {
  if (!req.user.schoolId) throw new Error('No school assigned to this admin.');
  return req.user.schoolId;
};

// NEW: Helper to generate a secure random password
const generatePassword = () => {
  // Generates something like: aB3!kL9@
  return crypto.randomBytes(4).toString('hex') + '!A' + crypto.randomBytes(2).toString('hex');
};

// =========================================================
// NEW: STUDENT ENROLLMENT HELPERS
// =========================================================
function sanitizeNameForUsername(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .slice(0, 20) || 'student';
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
  const parts = [
    pick(upper), pick(upper),
    pick(lower), pick(lower),
    pick(digits), pick(digits),
    pick(symbols),
  ];
  const all = upper + lower + digits + symbols;
  while (parts.length < 12) parts.push(pick(all));
  for (let i = parts.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [parts[i], parts[j]] = [parts[j], parts[i]];
  }
  return parts.join('');
}

// 1. Get Dashboard Stats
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
      revenue: 'KES 0', // Hook to Finance model later
      attendance: '0%'  // Hook to Attendance model later
    });
  } catch (error) {
    console.error('[SCH-ADMIN STATS ERROR]', error);
    res.status(500).json({ message: error.message });
  }
};

// 2. Get All Users for this School
exports.getSchoolUsers = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const users = await Schema.find({ schoolId })
      .select('name email role isActive isVerified createdAt')
      .sort({ createdAt: -1 });
      
    res.status(200).json(users);
  } catch (error) {
    res.status(500).json({ message: 'Failed to load users.' });
  }
};

// 3. Create a New User (Staff or Student) - UPDATED
exports.createUser = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    // UPDATED: Added classId, removed password
    const { name, email, role, classId } = req.body;

    // Security: Prevent Sch-Admin from creating System/Org Admins
    const allowedRoles = ['student', 'instructor', 'finance', 'librarian', 'academic'];
    if (!allowedRoles.includes(role)) {
      return res.status(403).json({ message: 'You cannot assign this role.' });
    }

    const existing = await Schema.findOne({ email: email.toLowerCase().trim() });
    if (existing) return res.status(400).json({ message: 'User already exists.' });

    // UPDATED: Auto-generate password
    const rawPassword = generatePassword();
    const hashedPassword = await bcrypt.hash(rawPassword, 12);

    const newUser = new Schema({
      name,
      email: email.toLowerCase().trim(),
      password: hashedPassword,
      role,
      schoolId, // Forcefully inject the Admin's schoolId
      classId: role === 'student' ? classId : null, // NEW: Assign class to students
      isActive: true,
      isVerified: true, // Auto-verify since Admin created it
      authMethods: ['password'],
      department: role === 'student' ? 'Student Body' : role.toUpperCase(),
    });

    await newUser.save();

    // NEW: Send email with credentials
    try {
      await sendSecurityEmail(
        email,
        'Welcome to SomeshaKakuma - Your Login Credentials',
        `Hello ${name},\n\nYour account has been created at your institution.\n\nLogin Details:\nEmail: ${email}\nPassword: ${rawPassword}\n\nPlease log in at http://localhost:5173/login to access your portal.\n\nIf you wish, you can change your password after logging in.`
      );
    } catch (emailErr) {
      console.error('[EMAIL FAILED] Could not send credentials to', email, emailErr.message);
      // Silently continue - user is created, admin can use "Reset Password" if needed
    }

    res.status(201).json({ message: 'User created and credentials emailed.', user: newUser });
  } catch (error) {
    console.error('[SCH-ADMIN CREATE USER ERROR]', error);
    res.status(500).json({ message: 'Failed to create user.' });
  }
};

// 4. Update User Role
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
    user.sessionVersion += 1; // Force re-login for security
    await user.save();

    res.status(200).json({ message: 'Role updated.', user });
  } catch (error) {
    res.status(500).json({ message: 'Failed to update role.' });
  }
};

// 5. Toggle User Status
exports.toggleUserStatus = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const user = await Schema.findOne({ _id: req.params.id, schoolId });
    
    if (!user) return res.status(404).json({ message: 'User not found.' });
    
    user.isActive = !user.isActive;
    user.sessionVersion += 1; // Force logout if deactivated
    await user.save();
    
    res.status(200).json({ message: `User ${user.isActive ? 'activated' : 'deactivated'}.` });
  } catch (error) {
    res.status(500).json({ message: 'Failed to update status.' });
  }
};
// 6. Delete User
exports.deleteUser = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { id } = req.params;

    const user = await Schema.findOne({ _id: id, schoolId });
    if (!user) return res.status(404).json({ message: 'User not found.' });

    // Prevent admin from deleting themselves
    if (user.email === req.user.email) {
      return res.status(400).json({ message: 'You cannot delete your own account.' });
    }

    await Schema.findOneAndDelete({ _id: id, schoolId });
    res.status(200).json({ message: 'User completely deleted.' });
  } catch (error) {
    console.error('[SCH-ADMIN DELETE USER ERROR]', error);
    res.status(500).json({ message: 'Failed to delete user.' });
  }
};

// =========================================================
// NEW: CREATE STUDENT — full enrollment with auto-generated credentials
// POST /api/sch-admin/students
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

    // Required-field validation
    if (!name || !admissionNumber || !classId || !streamId || !guardianName || !guardianPhone) {
      return res.status(400).json({
        message: 'Name, admission number, class, stream, guardian name and guardian phone are required.',
      });
    }

    // Admission number unique per school
    const dupAdmission = await Schema.findOne({
      schoolId, role: 'student', studentId: String(admissionNumber).trim(),
    });
    if (dupAdmission) {
      return res.status(400).json({ message: 'Admission number already exists in this school.' });
    }

    // Class + stream must belong to this school
    const parentClass = await Class.findOne({ _id: classId, schoolId });
    if (!parentClass) return res.status(400).json({ message: 'Class not found in your school.' });

    const stream = await ClassStream.findOne({ _id: streamId, classId, schoolId });
    if (!stream) return res.status(400).json({ message: 'Stream not found in the selected class.' });

    // Generate login username (email-shaped so existing auth accepts it)
    const nameSlug = sanitizeNameForUsername(name);
    const codeSlug = sanitizeCodeForSlug(schoolDoc.code);
    const baseUser = `${nameSlug}${String(admissionNumber).trim()}@student.${codeSlug}.somesha.app`.toLowerCase();
    let loginEmail = baseUser;
    let suffix = 1;
    while (await Schema.findOne({ email: loginEmail })) {
      loginEmail = baseUser.replace('@', `${suffix}@`);
      suffix += 1;
      if (suffix > 99) {
        return res.status(500).json({ message: 'Could not generate a unique username.' });
      }
    }

    // Generate password and hash
    const rawPassword = generateStrongPassword();
    const hashedPassword = await bcrypt.hash(rawPassword, 12);

    // Create student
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
      department: 'Student Body',
      isSystemGeneratedEmail: true,
    });
    await newStudent.save();

    // Pre-enrollment: create Enrollment with mandatory ClassSubjects for their stream.
    // Wrapped in try/catch — if it fails, student is still created; admin can re-enroll manually.
    let mandatoryCount = 0;
    try {
      const mandatorySubjects = await ClassSubject.find({
        schoolId, classStreamId: streamId, isMandatory: true,
      });
      mandatoryCount = mandatorySubjects.length;
      await Enrollment.findOneAndUpdate(
        { studentId: newStudent._id },
        {
          $set: {
            schoolId,
            classId,
            streamId,
            enrolledClassSubjectIds: mandatorySubjects.map((m) => m._id),
            clusterChoices: [],
            status: 'complete',
          },
        },
        { upsert: true, returnDocument: 'after' }
      );
    } catch (enrollErr) {
      console.warn('[STUDENT ENROLLMENT WARN]', enrollErr.message);
    }

    // Compose notification content
    const credLines = `Login: ${loginEmail}\nPassword: ${rawPassword}`;
    const smsBody =
      `SOMESHAKAKUMA: ${name} enrolled at ${schoolDoc.name}. ` +
      `${credLines.replace(/\n/g, ' ')}. Change password after first login.`;
    const emailBody =
      `Dear ${guardianName},\n\n` +
      `${name} has been enrolled at ${schoolDoc.name}.\n\n` +
      `${credLines}\n\n` +
      `Class: ${parentClass.name} ${stream.name}\n` +
      `Admission No: ${admissionNumber}\n\n` +
      `Please have the student log in and change their password after first login.\n\n` +
      `— SomeshaKakuma`;

    // Dispatch notifications (never fails the request)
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
    console.error('[CREATE STUDENT ERROR]', error.message);
    if (error.code === 11000) {
      return res.status(400).json({ message: 'Admission number or login email already exists.' });
    }
    return res.status(500).json({ message: 'Failed to create student.', detail: error.message });
  }
};

// =========================================================
// NEW: RESET STUDENT PASSWORD — admin-assisted recovery
// POST /api/sch-admin/students/:id/reset-password
// =========================================================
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

    // Best-effort SMS notification (fire and forget)
    const smsBody = `SOMESHAKAKUMA: Password reset for ${student.name}. New password: ${rawPassword}. Log in and change it.`;
    if (student.guardianPhone) sendSMS(student.guardianPhone, smsBody).catch(() => {});
    if (student.studentPhone) sendSMS(student.studentPhone, smsBody).catch(() => {});

    return res.status(200).json({
      message: 'Password reset. Share the new password with the student.',
      credentials: { loginEmail: student.email, password: rawPassword },
    });
  } catch (error) {
    console.error('[RESET STUDENT PASSWORD ERROR]', error.message);
    return res.status(500).json({ message: 'Failed to reset password.' });
  }
};