const Schema = require('../models/Schema');
const School = require('../models/School');
const Announcement = require('../models/Announcement');
const MeetingMinute = require('../models/MeetingMinute');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { sendSecurityEmail } = require('../utils/sendEmail');
const jwt = require('jsonwebtoken');

// Helper: Generate random password
const generatePassword = () => crypto.randomBytes(5).toString('hex') + '!A';

// 1. Overview & Stats
exports.getNetworkStats = async (req, res) => {
  try {
    const orgId = req.user.orgId || req.user._id; // Org Admin's ID is the orgId
    
    const schools = await School.find({ orgId });
    const schoolIds = schools.map(s => s._id);

    const totalStudents = await Schema.countDocuments({ schoolId: { $in: schoolIds }, role: 'student' });
    const totalStaff = await Schema.countDocuments({ schoolId: { $in: schoolIds }, role: { $ne: 'student' } });
    
    res.status(200).json({
      totalSchools: schools.length,
      totalStudents,
      totalStaff,
      revenue: 'KES 0' // Hook to Finance later
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// 2. Get All Schools
exports.getSchools = async (req, res) => {
  try {
    const orgId = req.user.orgId || req.user._id;
    const schools = await School.find({ orgId });
    
    // Attach student counts to each school
    const schoolsWithStats = await Promise.all(schools.map(async (school) => {
      const students = await Schema.countDocuments({ schoolId: school._id, role: 'student' });
      const staff = await Schema.countDocuments({ schoolId: school._id, role: { $ne: 'student' } });
      return {
        id: school._id,
        name: school.name,
        code: school.code,
        address: school.address,
        students,
        staff,
      };
    }));

    res.status(200).json(schoolsWithStats);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch schools.' });
  }
};

// 3. Create School & Sch-Admin
exports.createSchool = async (req, res) => {
  try {
    const orgId = req.user.orgId || req.user._id;
    const { schoolName, schoolCode, adminName, adminEmail } = req.body;

    // Check if code exists
    const existing = await School.findOne({ code: schoolCode });
    if (existing) return res.status(400).json({ message: 'School code already in use.' });

    // 1. Create School
    const school = new School({
      name: schoolName,
      code: schoolCode,
      orgId,
    });
    await school.save();

    // 2. Generate Admin Password & Create Admin
    const rawPassword = generatePassword();
    const hashedPassword = await bcrypt.hash(rawPassword, 12);

    const schAdmin = new Schema({
      name: adminName,
      email: adminEmail.toLowerCase().trim(),
      password: hashedPassword,
      role: 'sch-admin',
      schoolId: school._id,
      orgId,
      isVerified: true,
      isActive: true,
      authMethods: ['password'],
    });
    await schAdmin.save();

    // 3. Send Credentials via Email
    if (process.env.NODE_ENV !== 'test') {
      sendSecurityEmail(
        adminEmail,
        'Your SomeshaKakuma School Admin Account',
        `Welcome to SomeshaKakuma!\n\nYou have been assigned as the Administrator for ${schoolName}.\n\nLogin Details:\nEmail: ${adminEmail}\nPassword: ${rawPassword}\n\nPlease log in and change your password immediately.`
      ).catch(console.error);
    }

    res.status(201).json({ message: 'School created and Admin emailed.', school });
  } catch (error) {
    console.error('[CREATE SCHOOL ERROR]', error);
    res.status(500).json({ message: 'Failed to create school.' });
  }
};

// 4. Impersonate Sch-Admin (Secure)
exports.impersonateAdmin = async (req, res) => {
  try {
    const { schoolId } = req.params;
    const { orgAdminPassword } = req.body;
    const orgId = req.user.orgId || req.user._id;

    // 1. Verify the Org Admin's own password for security
    const orgAdmin = await Schema.findById(orgId).select('+password');
    const isMatch = await bcrypt.compare(orgAdminPassword, orgAdmin.password);
    if (!isMatch) return res.status(401).json({ message: 'Incorrect Org Admin password.' });

    // 2. Find the target Sch-Admin
    const schAdmin = await Schema.findOne({ schoolId, role: 'sch-admin' });
    if (!schAdmin) return res.status(404).json({ message: 'No Sch-Admin found for this school.' });

    // 3. Generate short-lived Impersonation Token (1 Hour)
    const token = jwt.sign(
      { id: String(schAdmin._id), role: schAdmin.role, sv: schAdmin.sessionVersion, impersonatedBy: orgAdmin._id },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    // 4. Audit Log (In production, save this to DB)
    console.log(`[SECURITY AUDIT] Org Admin ${orgAdmin.email} impersonated Sch Admin ${schAdmin.email} for school ${schoolId}`);

    res.status(200).json({ 
      message: 'Impersonation token generated.', 
      token, 
      user: { id: schAdmin._id, name: schAdmin.name, email: schAdmin.email, role: 'sch-admin' }
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to impersonate.' });
  }
};

// 5. Announcements
exports.createAnnouncement = async (req, res) => {
  try {
    const orgId = req.user.orgId || req.user._id;
    const { title, content, targetSchools } = req.body;

    const ann = new Announcement({
      title,
      content,
      targetSchools: targetSchools || [], // Empty = All
      createdBy: req.user._id,
      orgId,
    });
    await ann.save();

    res.status(201).json({ message: 'Announcement sent successfully.', announcement: ann });
  } catch (error) {
    res.status(500).json({ message: 'Failed to create announcement.' });
  }
};

// 6. Get Rankings (Network & Specific School)
exports.getRankings = async (req, res) => {
  try {
    const orgId = req.user.orgId || req.user._id;
    const { schoolId } = req.query;

    let schoolFilter = { orgId };
    if (schoolId) {
      schoolFilter = { _id: schoolId, orgId }; // Ensure the school belongs to this org
    }

    const schools = await School.find(schoolFilter);
    const schoolIds = schools.map(s => s._id);

    // Fetch top students across the selected schools
    const topStudents = await Schema.find({ schoolId: { $in: schoolIds }, role: 'student' })
      .sort({ averageScore: -1 }) // Assumes 'averageScore' field exists on students
      .limit(10)
      .select('name schoolId averageScore');

    res.status(200).json({ topStudents });
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch rankings.' });
  }
};