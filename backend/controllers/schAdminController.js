const Schema = require('../models/Schema');
const School = require('../models/School');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { sendSecurityEmail } = require('../utils/sendEmail'); // <-- NEW IMPORT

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