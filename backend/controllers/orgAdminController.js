const Schema = require('../models/Schema');
const School = require('../models/School');
const Announcement = require('../models/Announcement');
const Notification = require('../models/Notification');
const MeetingMinute = require('../models/MeetingMinute');
const Transaction = require('../models/Transaction');
const Result = require('../models/Result');
const Exam = require('../models/Exam');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const mongoose = require('mongoose');
const sendEmail = require('../utils/sendEmail');
const jwt = require('jsonwebtoken');

const generatePassword = () => {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*';
  const pick = (characters) => characters[Math.floor(Math.random() * characters.length)];
  const parts = [pick(upper), pick(upper), pick(lower), pick(lower), pick(digits), pick(digits), pick(symbols)];
  const all = upper + lower + digits + symbols;
  while (parts.length < 12) parts.push(pick(all));
  for (let index = parts.length - 1; index > 0; index -= 1) {
    const target = Math.floor(Math.random() * (index + 1));
    [parts[index], parts[target]] = [parts[target], parts[index]];
  }
  return parts.join('');
};
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_DOMAIN_PATTERN = /^(?=.{1,120}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const SCHOOL_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{1,39}$/;
const ACADEMIC_YEAR_PATTERN = /^\d{4}(?:-\d{4})?$/;
const TERM_VALUES = new Set(['', 'term1', 'term2', 'term3']);

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function getOrganizationId(user) {
  return user.role === 'org-admin' ? user._id : user.orgId || user._id;
}

function cleanText(value, maximum) {
  if (typeof value !== 'string' || value.length > maximum) {
    throw httpError(400, `A text field exceeds ${maximum} characters.`);
  }
  return value.trim();
}

function parseSchoolDate(value, label) {
  if (value === '' || value === null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw httpError(400, `${label} must use YYYY-MM-DD format.`);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw httpError(400, `${label} is not a valid date.`);
  }
  return date;
}

function validateSchoolSettings(settings) {
  if (settings === undefined) return null;
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw httpError(400, 'School operational settings must be an object.');
  }
  const allowed = new Set(['academicYear', 'currentTerm', 'termStartDate', 'termEndDate', 'timezone']);
  const unexpected = Object.keys(settings).find((field) => !allowed.has(field));
  if (unexpected) throw httpError(400, `Unsupported operational setting: ${unexpected}.`);

  const updates = {};
  if (settings.academicYear !== undefined) {
    const academicYear = cleanText(settings.academicYear, 20);
    if (academicYear && !ACADEMIC_YEAR_PATTERN.test(academicYear)) {
      throw httpError(400, 'Academic year must be a year such as 2026 or 2026-2027.');
    }
    updates.academicYear = academicYear;
  }
  if (settings.currentTerm !== undefined) {
    if (!TERM_VALUES.has(settings.currentTerm)) throw httpError(400, 'Choose a valid current term.');
    updates.currentTerm = settings.currentTerm;
  }
  if (settings.timezone !== undefined) {
    const timezone = cleanText(settings.timezone, 64);
    if (!timezone) throw httpError(400, 'Choose a valid IANA timezone.');
    try {
      new Intl.DateTimeFormat('en', { timeZone: timezone });
    } catch (_error) {
      throw httpError(400, 'Choose a valid IANA timezone.');
    }
    updates.timezone = timezone;
  }
  if (settings.termStartDate !== undefined) updates.termStartDate = parseSchoolDate(settings.termStartDate, 'Term start date');
  if (settings.termEndDate !== undefined) updates.termEndDate = parseSchoolDate(settings.termEndDate, 'Term end date');
  return updates;
}

function validateSchoolUpdates(body, currentSchool) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw httpError(400, 'A school update object is required.');
  }
  const allowed = new Set([
    'name', 'code', 'address', 'phone', 'logo', 'emailDomain', 'settings',
    'adminName', 'adminEmail', 'confirmCodeChange',
  ]);
  const unexpected = Object.keys(body).find((field) => !allowed.has(field));
  if (unexpected) throw httpError(400, `Unsupported school field: ${unexpected}.`);

  const updates = {};
  for (const [field, maximum] of [
    ['name', 120], ['code', 40], ['address', 500], ['phone', 40],
    ['logo', 2048], ['emailDomain', 120], ['adminName', 120], ['adminEmail', 254],
  ]) {
    if (body[field] === undefined) continue;
    updates[field] = cleanText(body[field], maximum);
  }
  if (updates.name !== undefined && !updates.name) throw httpError(400, 'School name cannot be empty.');
  if (updates.code !== undefined) {
    updates.code = updates.code.toUpperCase();
    if (!SCHOOL_CODE_PATTERN.test(updates.code)) {
      throw httpError(400, 'School code must be 2 to 40 letters, numbers, dots, hyphens, or underscores.');
    }
    if (updates.code !== currentSchool.code && body.confirmCodeChange !== true) {
      throw httpError(400, 'Confirm the school code change before saving.');
    }
  }
  if (updates.phone && !/^[+0-9()\-\s]{6,40}$/.test(updates.phone)) {
    throw httpError(400, 'Enter a valid school phone number.');
  }
  if (updates.logo) {
    try {
      const logoUrl = new URL(updates.logo);
      if (logoUrl.protocol !== 'https:') throw new Error('not https');
    } catch (_error) {
      throw httpError(400, 'Logo must be an HTTPS image URL.');
    }
  }
  if (updates.emailDomain) {
    updates.emailDomain = updates.emailDomain.toLowerCase();
    if (!EMAIL_DOMAIN_PATTERN.test(updates.emailDomain)) {
      throw httpError(400, 'Enter a valid email domain, such as school.example.');
    }
  }
  if (updates.adminName !== undefined && !updates.adminName) {
    throw httpError(400, 'School administrator name cannot be empty.');
  }
  if (updates.adminEmail !== undefined) {
    updates.adminEmail = updates.adminEmail.toLowerCase();
    if (!EMAIL_PATTERN.test(updates.adminEmail)) throw httpError(400, 'Enter a valid school administrator email.');
  }

  const settingsUpdates = validateSchoolSettings(body.settings);
  if (settingsUpdates) {
    const currentStart = settingsUpdates.termStartDate !== undefined
      ? settingsUpdates.termStartDate
      : currentSchool.settings?.termStartDate;
    const currentEnd = settingsUpdates.termEndDate !== undefined
      ? settingsUpdates.termEndDate
      : currentSchool.settings?.termEndDate;
    if (currentStart && currentEnd && currentStart > currentEnd) {
      throw httpError(400, 'Term start date must be on or before the term end date.');
    }
  }
  return { updates, settingsUpdates };
}

function serializeSchool(school, admin) {
  const formatDate = (value) => {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
  };
  return {
    id: String(school._id),
    name: school.name,
    code: school.code,
    address: school.address || '',
    phone: school.phone || '',
    logo: school.logo || '',
    emailDomain: school.emailDomain || '',
    settings: {
      academicYear: school.settings?.academicYear || '',
      currentTerm: school.settings?.currentTerm || '',
      termStartDate: formatDate(school.settings?.termStartDate),
      termEndDate: formatDate(school.settings?.termEndDate),
      timezone: school.settings?.timezone || 'Africa/Nairobi',
    },
    admin: admin ? {
      id: String(admin._id),
      name: admin.name,
      email: admin.email,
      isActive: admin.isActive !== false,
    } : null,
  };
}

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
    const orgId = getOrganizationId(req.user);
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
    console.error('[ORG_ADMIN_NETWORK_STATS]', error);
    res.status(500).json({ message: 'Failed to fetch network statistics.' });
  }
};

/* =========================================================
   2. Schools
   ========================================================= */
exports.getSchools = async (req, res) => {
  try {
    const orgId = getOrganizationId(req.user);
    const schools = await School.find({ orgId })
      .select('_id name code address phone logo emailDomain settings')
      .lean();
    const accountCounts = await getSchoolAccountCounts(schools.map((school) => school._id));
    const admins = schools.length
      ? await Schema.find({ schoolId: { $in: schools.map((school) => school._id) }, role: 'sch-admin' })
        .select('_id name email isActive schoolId')
        .sort({ createdAt: 1 })
        .lean()
      : [];
    const adminBySchool = new Map();
    for (const admin of admins) {
      const key = String(admin.schoolId);
      if (!adminBySchool.has(key)) adminBySchool.set(key, admin);
    }
    const schoolsWithStats = schools.map((school) => {
      const counts = accountCounts.get(String(school._id)) || { students: 0, staff: 0 };
      return {
        ...serializeSchool(school, adminBySchool.get(String(school._id))),
        students: counts.students,
        staff: counts.staff,
      };
    });

    res.status(200).json(schoolsWithStats);
  } catch (error) {
    console.error('[ORG_ADMIN_SCHOOLS]', error);
    res.status(500).json({ message: 'Failed to fetch schools.' });
  }
};

exports.updateSchool = async (req, res) => {
  let session;
  try {
    session = await mongoose.startSession();
    const orgId = getOrganizationId(req.user);
    if (!mongoose.isValidObjectId(req.params.schoolId)) {
      throw httpError(404, 'School not found.');
    }
    const school = await School.findOne({ _id: req.params.schoolId, orgId });
    if (!school) throw httpError(404, 'School not found.');
    const { updates, settingsUpdates } = validateSchoolUpdates(req.body, school);

    const schoolFields = {};
    for (const field of ['name', 'code', 'address', 'phone', 'logo', 'emailDomain']) {
      if (updates[field] !== undefined) schoolFields[field] = updates[field];
    }
    if (updates.code !== undefined && updates.code !== school.code) {
      const duplicateCode = await School.findOne({
        code: updates.code,
        _id: { $ne: school._id },
      }).select('_id').lean();
      if (duplicateCode) throw httpError(409, 'School code already in use.');
    }

    const adminFields = {};
    if (updates.adminName !== undefined) adminFields.name = updates.adminName;
    if (updates.adminEmail !== undefined) adminFields.email = updates.adminEmail;
    let admin = null;
    if (Object.keys(adminFields).length) {
      admin = await Schema.findOne({ schoolId: school._id, role: 'sch-admin' })
        .select('+sessionVersion')
        .sort({ createdAt: 1 });
      if (!admin) throw httpError(409, 'This school does not have a school administrator account.');
      if (adminFields.email) {
        const duplicateEmail = await Schema.findOne({
          email: adminFields.email,
          _id: { $ne: admin._id },
        }).select('_id').lean();
        if (duplicateEmail) throw httpError(409, 'A user already uses that email address.');
      }
    }

    await session.withTransaction(async () => {
      Object.assign(school, schoolFields);
      if (settingsUpdates) {
        school.settings = { ...(school.settings?.toObject?.() || school.settings || {}), ...settingsUpdates };
      }
      await school.save({ session });
      if (admin) {
        Object.assign(admin, adminFields);
        if (adminFields.email) {
          admin.isVerified = true;
          admin.sessionVersion = Number(admin.sessionVersion || 0) + 1;
        }
        await admin.save({ session });
      }
    });

    console.info('[ORG ADMIN SCHOOL UPDATE]', {
      orgId: String(orgId),
      schoolId: String(school._id),
      actorId: String(req.user._id || ''),
      fields: Object.keys({ ...schoolFields, ...settingsUpdates, ...adminFields }),
    });
    return res.json({ school: serializeSchool(school, admin) });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    if (statusCode >= 500) console.error('[ORG ADMIN SCHOOL UPDATE ERROR]', error);
    return res.status(statusCode).json({
      message: statusCode < 500 ? error.message : 'Unable to update the school.',
    });
  } finally {
    if (session) await session.endSession();
  }
};

exports.resendSchoolAdminCredentials = async (req, res) => {
  try {
    const orgId = getOrganizationId(req.user);
    if (!mongoose.isValidObjectId(req.params.schoolId)) {
      return res.status(404).json({ message: 'School not found.' });
    }
    const school = await School.findOne({ _id: req.params.schoolId, orgId }).select('_id name');
    if (!school) return res.status(404).json({ message: 'School not found.' });
    const admin = await Schema.findOne({ schoolId: school._id, role: 'sch-admin' })
      .select('+password +sessionVersion')
      .sort({ createdAt: 1 });
    if (!admin) return res.status(409).json({ message: 'This school does not have a school administrator account.' });
    if (admin.isActive === false) return res.status(409).json({ message: 'Activate the school administrator account before reissuing credentials.' });

    const rawPassword = generatePassword();
    admin.password = await bcrypt.hash(rawPassword, 12);
    admin.sessionVersion = Number(admin.sessionVersion || 0) + 1;
    admin.passwordChangedAt = null;
    await admin.save();

    const credentials = { loginEmail: admin.email, password: rawPassword };
    const message =
      `Hello ${admin.name},\n\n` +
      `Your SomeshaKakuma school administrator credentials have been re-issued for ${school.name}.\n\n` +
      `Login: ${admin.email}\nPassword: ${rawPassword}\n\n` +
      `Please log in and change this password immediately.\n\n— SomeshaKakuma`;

    if (process.env.NODE_ENV === 'test') {
      return res.json({
        message: 'Credentials re-issued.',
        credentials,
        delivery: { status: 'sent', provider: 'test' },
      });
    }
    try {
      await sendEmail.sendSecurityEmail(admin.email, `Your ${school.name} SomeshaKakuma credentials`, message);
      return res.json({
        message: 'Credentials re-issued and emailed.',
        credentials,
        delivery: { status: 'sent', provider: 'brevo' },
      });
    } catch (emailError) {
      console.error('[ORG ADMIN CREDENTIAL RESEND ERROR]', {
        orgId: String(orgId),
        schoolId: String(school._id),
        adminId: String(admin._id),
        error: emailError.message,
      });
      return res.status(502).json({
        message: 'Credentials were reset but the email could not be delivered. Copy the credentials below and retry delivery later.',
        credentials,
        delivery: { status: 'failed', provider: 'brevo' },
      });
    }
  } catch (error) {
    const statusCode = error.statusCode || 500;
    if (statusCode >= 500) console.error('[ORG ADMIN CREDENTIAL RESEND ERROR]', error);
    return res.status(statusCode).json({
      message: statusCode < 500 ? error.message : 'Unable to re-issue school administrator credentials.',
    });
  }
};

/* =========================================================
   3. Create School + Sch-Admin
   ========================================================= */
exports.createSchool = async (req, res) => {
  try {
    const orgId = getOrganizationId(req.user);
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
      sendEmail.sendSecurityEmail(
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
    const orgId = getOrganizationId(req.user);

    const orgAdmin = await Schema.findById(orgId).select('+password');
    const isMatch = await bcrypt.compare(orgAdminPassword, orgAdmin.password);
    if (!isMatch) return res.status(401).json({ message: 'Incorrect Org Admin password.' });

    const ownedSchool = await School.findOne({ _id: schoolId, orgId }).select('_id');
    if (!ownedSchool) return res.status(404).json({ message: 'School not found.' });
    const schAdmin = await Schema.findOne({ schoolId: ownedSchool._id, role: 'sch-admin' });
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
    const orgId = getOrganizationId(req.user);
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
    const orgId = getOrganizationId(req.user);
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
    const orgId = getOrganizationId(req.user);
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
    const orgId = getOrganizationId(req.user);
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
    const orgId = getOrganizationId(req.user);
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
    const orgId = getOrganizationId(req.user);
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
    const orgId = getOrganizationId(req.user);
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