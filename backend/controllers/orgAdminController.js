const Schema = require('../models/Schema');
const School = require('../models/School');
const Announcement = require('../models/Announcement');
const Notification = require('../models/Notification');
const MeetingMinute = require('../models/MeetingMinute');
const Transaction = require('../models/Transaction');
const Result = require('../models/Result');
const Exam = require('../models/Exam');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { sendSecurityEmail } = require('../utils/sendEmail');
const jwt = require('jsonwebtoken');

const generatePassword = () => crypto.randomBytes(5).toString('hex') + '!A';

async function getSchoolAccountCounts(schoolIds) {
  if (!schoolIds.length) return new Map();
  const rows = await Schema.aggregate([
    { $match: { schoolId: { $in: schoolIds } } },
    {
      $group: {
        _id: '$schoolId',
        students: { $sum: { $cond: [{ $eq: ['$role', 'student'] }, 1, 0] } },
        staff: { $sum: { $cond: [{ $ne: ['$role', 'student'] }, 1, 0] } },
      },
    },
  ]);
  return new Map(rows.map((row) => [String(row._id), {
    students: row.students,
    staff: row.staff,
  }]));
}

/* =========================================================
   Private helper — dispatch notifications to sch-admins
   ========================================================= */
async function dispatchAnnouncementNotifications({ announcement, orgId }) {
  try {
    // Determine recipient schools: use targetSchools if provided, else all schools in org
    let schoolIds = (announcement.targetSchools || []).map((s) => (typeof s === 'string' ? s : String(s._id || s)));
    if (schoolIds.length === 0) {
      const orgSchools = await School.find({ orgId }).select('_id').lean();
      schoolIds = orgSchools.map((s) => String(s._id));
    }
    if (schoolIds.length === 0) return;

    // Find sch-admins of those schools
    const admins = await Schema.find({
      schoolId: { $in: schoolIds },
      role: 'sch-admin',
      isActive: true,
    }).select('_id schoolId').lean();

    if (admins.length === 0) return;

    const docs = admins.map((a) => ({
      schoolId: a.schoolId,
      recipientId: a._id,
      recipientRole: 'sch-admin',
      type: 'org_announcement',
      title: `Organization announcement: ${announcement.title}`,
      message: String(announcement.content || '').slice(0, 200),
      relatedId: announcement._id,
      link: '',
    }));

    await Notification.insertMany(docs, { ordered: false });
  } catch (err) {
    console.error('[ANNOUNCEMENT NOTIFY ERROR]', err.message);
  }
}

/* =========================================================
   1. Overview & Stats
   ========================================================= */
exports.getNetworkStats = async (req, res) => {
  try {
    const orgId = req.user.orgId || req.user._id;
    const schools = await School.find({ orgId }).select('_id').lean();
    const schoolIds = schools.map((s) => s._id);
    const accountCounts = await getSchoolAccountCounts(schoolIds);
    const totals = [...accountCounts.values()].reduce((counts, schoolCounts) => ({
      totalStudents: counts.totalStudents + schoolCounts.students,
      totalStaff: counts.totalStaff + schoolCounts.staff,
    }), { totalStudents: 0, totalStaff: 0 });

    res.status(200).json({
      totalSchools: schools.length,
      ...totals,
      revenue: 'KES 0',
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/* =========================================================
   2. Schools
   ========================================================= */
exports.getSchools = async (req, res) => {
  try {
    const orgId = req.user.orgId || req.user._id;
    const schools = await School.find({ orgId })
      .select('_id name code address')
      .lean();
    const accountCounts = await getSchoolAccountCounts(schools.map((school) => school._id));
    const schoolsWithStats = schools.map((school) => {
      const counts = accountCounts.get(String(school._id)) || { students: 0, staff: 0 };
      return {
        id: school._id,
        name: school.name,
        code: school.code,
        address: school.address,
        students: counts.students,
        staff: counts.staff,
      };
    });

    res.status(200).json(schoolsWithStats);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch schools.' });
  }
};

/* =========================================================
   3. Create School + Sch-Admin
   ========================================================= */
exports.createSchool = async (req, res) => {
  try {
    const orgId = req.user.orgId || req.user._id;
    const { schoolName, schoolCode, adminName, adminEmail } = req.body;

    const existing = await School.findOne({ code: schoolCode });
    if (existing) return res.status(400).json({ message: 'School code already in use.' });

    const school = new School({ name: schoolName, code: schoolCode, orgId });
    await school.save();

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

/* =========================================================
   4. Impersonate Sch-Admin
   ========================================================= */
exports.impersonateAdmin = async (req, res) => {
  try {
    const { schoolId } = req.params;
    const { orgAdminPassword } = req.body;
    const orgId = req.user.orgId || req.user._id;

    const orgAdmin = await Schema.findById(orgId).select('+password');
    const isMatch = await bcrypt.compare(orgAdminPassword, orgAdmin.password);
    if (!isMatch) return res.status(401).json({ message: 'Incorrect Org Admin password.' });

    const schAdmin = await Schema.findOne({ schoolId, role: 'sch-admin' });
    if (!schAdmin) return res.status(404).json({ message: 'No Sch-Admin found for this school.' });

    const token = jwt.sign(
      { id: String(schAdmin._id), role: schAdmin.role, sv: schAdmin.sessionVersion, impersonatedBy: orgAdmin._id },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    console.log(`[SECURITY AUDIT] Org Admin ${orgAdmin.email} impersonated Sch Admin ${schAdmin.email} for school ${schoolId}`);

    res.status(200).json({
      message: 'Impersonation token generated.',
      token,
      user: { id: schAdmin._id, name: schAdmin.name, email: schAdmin.email, role: 'sch-admin' },
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to impersonate.' });
  }
};

/* =========================================================
   5. Announcements — LIST (org-wide only)
   ========================================================= */
exports.getAnnouncements = async (req, res) => {
  try {
    const orgId = req.user.orgId || req.user._id;
    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const skip = Number(req.query.skip) || 0;

    const [items, total] = await Promise.all([
      Announcement.find({ orgId, schoolId: null })
        .populate('targetSchools', 'name code')
        .populate('createdBy', 'name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Announcement.countDocuments({ orgId, schoolId: null }),
    ]);

    res.status(200).json({ items, total });
  } catch (error) {
    console.error('[GET ANNOUNCEMENTS ERROR]', error);
    res.status(500).json({ message: 'Failed to load announcements.' });
  }
};

/* =========================================================
   6. Announcements — CREATE (forces schoolId=null, notifies sch-admins)
   ========================================================= */
exports.createAnnouncement = async (req, res) => {
  try {
    const orgId = req.user.orgId || req.user._id;
    const { title, content, targetSchools, priority, attachments } = req.body;

    if (!title || !String(title).trim()) return res.status(400).json({ message: 'Title is required.' });
    if (!content || !String(content).trim()) return res.status(400).json({ message: 'Content is required.' });

    const cleanAttachments = Array.isArray(attachments)
      ? attachments
          .filter((a) => a && a.url && a.fileName)
          .map((a) => ({
            url: String(a.url),
            fileName: String(a.fileName),
            mimeType: String(a.mimeType || ''),
            size: Number(a.size) || 0,
          }))
      : [];

    let cleanSchools = [];
    if (Array.isArray(targetSchools) && targetSchools.length > 0) {
      const unique = [...new Set(targetSchools.map(String))];
      const owned = await School.find({ _id: { $in: unique }, orgId }).select('_id').lean();
      if (owned.length !== unique.length) {
        return res.status(400).json({ message: 'One or more selected schools do not belong to your organization.' });
      }
      cleanSchools = owned.map((s) => s._id);
    }

    const ann = new Announcement({
      title: String(title).trim().slice(0, 200),
      content: String(content).trim().slice(0, 5000),
      schoolId: null, // org-wide
      targetSchools: cleanSchools,
      priority: ['normal', 'high', 'urgent'].includes(priority) ? priority : 'normal',
      attachments: cleanAttachments,
      createdBy: req.user._id,
      orgId,
    });
    await ann.save();
    await ann.populate('targetSchools', 'name code');

    // Notify sch-admins (fire-and-forget)
    dispatchAnnouncementNotifications({ announcement: ann, orgId });

    res.status(201).json({ message: 'Announcement posted.', announcement: ann });
  } catch (error) {
    console.error('[CREATE ANNOUNCEMENT ERROR]', error);
    res.status(500).json({ message: 'Failed to create announcement.' });
  }
};

/* =========================================================
   7. Announcements — UPDATE (org-wide only)
   ========================================================= */
exports.updateAnnouncement = async (req, res) => {
  try {
    const orgId = req.user.orgId || req.user._id;
    const { id } = req.params;
    const { title, content, targetSchools, priority, attachments } = req.body || {};

    const ann = await Announcement.findOne({ _id: id, orgId, schoolId: null });
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' });

    if (title !== undefined) {
      if (!String(title).trim()) return res.status(400).json({ message: 'Title cannot be empty.' });
      ann.title = String(title).trim().slice(0, 200);
    }
    if (content !== undefined) {
      if (!String(content).trim()) return res.status(400).json({ message: 'Content cannot be empty.' });
      ann.content = String(content).trim().slice(0, 5000);
    }
    if (priority !== undefined && ['normal', 'high', 'urgent'].includes(priority)) {
      ann.priority = priority;
    }

    if (attachments !== undefined) {
      ann.attachments = Array.isArray(attachments)
        ? attachments
            .filter((a) => a && a.url && a.fileName)
            .map((a) => ({
              url: String(a.url),
              fileName: String(a.fileName),
              mimeType: String(a.mimeType || ''),
              size: Number(a.size) || 0,
            }))
        : [];
    }

    if (targetSchools !== undefined) {
      if (!Array.isArray(targetSchools) || targetSchools.length === 0) {
        ann.targetSchools = [];
      } else {
        const unique = [...new Set(targetSchools.map(String))];
        const owned = await School.find({ _id: { $in: unique }, orgId }).select('_id').lean();
        if (owned.length !== unique.length) {
          return res.status(400).json({ message: 'One or more selected schools do not belong to your organization.' });
        }
        ann.targetSchools = owned.map((s) => s._id);
      }
    }

    await ann.save();
    await ann.populate('targetSchools', 'name code');

    // Refresh notification text for all recipients
    await Notification.updateMany(
      { relatedId: ann._id, type: 'org_announcement' },
      {
        $set: {
          title: `Organization announcement: ${ann.title}`,
          message: String(ann.content || '').slice(0, 200),
        },
      }
    );

    res.status(200).json({ message: 'Announcement updated.', announcement: ann });
  } catch (error) {
    console.error('[UPDATE ANNOUNCEMENT ERROR]', error);
    res.status(500).json({ message: 'Failed to update announcement.' });
  }
};

/* =========================================================
   8. Announcements — DELETE (org-wide only, cleans up notifications)
   ========================================================= */
exports.deleteAnnouncement = async (req, res) => {
  try {
    const orgId = req.user.orgId || req.user._id;
    const { id } = req.params;
    const ann = await Announcement.findOneAndDelete({ _id: id, orgId, schoolId: null });
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' });

    // Remove related notifications so sch-admins don't see dead links
    await Notification.deleteMany({ relatedId: ann._id, type: 'org_announcement' });

    res.status(200).json({ message: 'Announcement deleted.' });
  } catch (error) {
    console.error('[DELETE ANNOUNCEMENT ERROR]', error);
    res.status(500).json({ message: 'Failed to delete announcement.' });
  }
};

/* =========================================================
   9. Finance Overview
   ========================================================= */
exports.getFinanceOverview = async (req, res) => {
  try {
    const orgId = req.user.orgId || req.user._id;
    const schools = await School.find({ orgId }).select('name code').lean();
    const schoolIds = schools.map((s) => s._id);
    const schoolById = new Map(schools.map((s) => [String(s._id), s]));

    const transactions = await Transaction.find({ schoolId: { $in: schoolIds } })
      .sort({ date: -1 })
      .lean();

    const totalCollected = transactions.filter((t) => t.type === 'Fee').reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const totalExpenses = transactions.filter((t) => t.type !== 'Fee').reduce((s, t) => s + (Number(t.amount) || 0), 0);

    const bySchool = schools.map((s) => {
      const stTx = transactions.filter((t) => String(t.schoolId) === String(s._id));
      const collected = stTx.filter((t) => t.type === 'Fee').reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
      const expenses = stTx.filter((t) => t.type !== 'Fee').reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
      return {
        schoolId: s._id,
        schoolName: s.name,
        schoolCode: s.code,
        collected,
        expenses,
        net: collected - expenses,
      };
    }).sort((a, b) => b.collected - a.collected);

    const recent = transactions.slice(0, 15).map((t) => ({
      id: t._id,
      type: t.type,
      amount: t.amount,
      description: t.description,
      receiptNo: t.receiptNo,
      date: t.date,
      status: t.status,
      schoolId: t.schoolId,
      schoolName: schoolById.get(String(t.schoolId))?.name || 'Unknown',
    }));

    res.status(200).json({
      totalCollected,
      totalExpenses,
      netIncome: totalCollected - totalExpenses,
      bySchool,
      recent,
    });
  } catch (error) {
    console.error('[FINANCE OVERVIEW ERROR]', error);
    res.status(500).json({ message: 'Failed to load finance overview.' });
  }
};

/* =========================================================
   10. Performance Overview
   ========================================================= */
exports.getPerformanceOverview = async (req, res) => {
  try {
    const orgId = req.user.orgId || req.user._id;
    const schools = await School.find({ orgId }).select('name code').lean();
    const schoolIds = schools.map((s) => s._id);
    const schoolById = new Map(schools.map((s) => [String(s._id), s]));

    const results = await Result.find({ schoolId: { $in: schoolIds } })
      .populate('studentId', 'name email')
      .populate('examId', 'title subject maxMarks date')
      .lean();

    const studentMap = new Map();
    results.forEach((r) => {
      if (!r.studentId || !r.examId) return;
      const key = String(r.studentId._id);
      if (!studentMap.has(key)) {
        studentMap.set(key, {
          studentId: r.studentId._id,
          name: r.studentId.name,
          email: r.studentId.email,
          schoolId: r.schoolId,
          scores: [],
        });
      }
      const pct = r.examId.maxMarks > 0 ? (r.marksObtained / r.examId.maxMarks) * 100 : 0;
      studentMap.get(key).scores.push(pct);
    });

    const topStudents = Array.from(studentMap.values())
      .map((s) => ({
        studentId: s.studentId,
        name: s.name,
        email: s.email,
        schoolId: s.schoolId,
        schoolName: schoolById.get(String(s.schoolId))?.name || '',
        averagePercentage: Math.round(s.scores.reduce((a, b) => a + b, 0) / s.scores.length),
        examsCount: s.scores.length,
      }))
      .sort((a, b) => b.averagePercentage - a.averagePercentage)
      .slice(0, 20);

    const schoolScores = new Map();
    results.forEach((r) => {
      if (!r.examId) return;
      const key = String(r.schoolId);
      if (!schoolScores.has(key)) schoolScores.set(key, { schoolId: r.schoolId, scores: [] });
      const pct = r.examId.maxMarks > 0 ? (r.marksObtained / r.examId.maxMarks) * 100 : 0;
      schoolScores.get(key).scores.push(pct);
    });

    const topSchools = Array.from(schoolScores.values())
      .map((s) => ({
        schoolId: s.schoolId,
        name: schoolById.get(String(s.schoolId))?.name || '',
        code: schoolById.get(String(s.schoolId))?.code || '',
        averagePercentage: Math.round(s.scores.reduce((a, b) => a + b, 0) / s.scores.length),
        resultsCount: s.scores.length,
      }))
      .sort((a, b) => b.averagePercentage - a.averagePercentage)
      .slice(0, 10);

    const recentExams = await Exam.find({ schoolId: { $in: schoolIds } })
      .sort({ date: -1 })
      .limit(10)
      .select('title subject date type status schoolId')
      .lean();

    res.status(200).json({
      topStudents,
      topSchools,
      recentExams: recentExams.map((e) => ({
        ...e,
        schoolName: schoolById.get(String(e.schoolId))?.name || '',
      })),
    });
  } catch (error) {
    console.error('[PERFORMANCE OVERVIEW ERROR]', error);
    res.status(500).json({ message: 'Failed to load performance overview.' });
  }
};

/* =========================================================
   11. Legacy rankings
   ========================================================= */
exports.getRankings = async (req, res) => {
  try {
    const orgId = req.user.orgId || req.user._id;
    const { schoolId } = req.query;

    let schoolFilter = { orgId };
    if (schoolId) schoolFilter = { _id: schoolId, orgId };

    const schools = await School.find(schoolFilter);
    const schoolIds = schools.map((s) => s._id);

    const topStudents = await Schema.find({ schoolId: { $in: schoolIds }, role: 'student' })
      .sort({ averageScore: -1 })
      .limit(10)
      .select('name schoolId averageScore');

    res.status(200).json({ topStudents });
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch rankings.' });
  }
};