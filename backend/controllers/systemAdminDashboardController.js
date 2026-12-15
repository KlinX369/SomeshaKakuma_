const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const Schema = require('../models/Schema');
const School = require('../models/School');
const { sendSecurityEmail } = require('../utils/sendEmail');

const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function makeTemporaryPassword() {
  return `${crypto.randomBytes(8).toString('hex')}aA!3`;
}

function accountCountsBySchool(rows) {
  return new Map(rows.map((row) => [
    String(row._id),
    { students: row.studentCount, staff: row.staffCount },
  ]));
}

async function getAccountCounts(schoolIds) {
  if (!schoolIds.length) return new Map();
  const rows = await Schema.aggregate([
    { $match: { schoolId: { $in: schoolIds } } },
    {
      $group: {
        _id: '$schoolId',
        studentCount: { $sum: { $cond: [{ $eq: ['$role', 'student'] }, 1, 0] } },
        staffCount: {
          $sum: {
            $cond: [
              { $and: [{ $ne: ['$role', 'student'] }, { $ne: ['$role', 'org-admin'] }] },
              1,
              0,
            ],
          },
        },
      },
    },
  ]);
  return accountCountsBySchool(rows);
}

async function sendTemporaryCredentials(email, subject, name, rawPassword) {
  if (process.env.NODE_ENV === 'test') return true;
  const frontendUrl = String(process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
  try {
    await sendSecurityEmail(
      email,
      subject,
      `Hello ${name},\n\nYour SomeshaKakuma account has been created.\n\nEmail: ${email}\nTemporary password: ${rawPassword}\n\nSign in at ${frontendUrl}/login and change your password after signing in.`
    );
    return true;
  } catch (error) {
    console.error('[SYSTEM_ADMIN_CREDENTIAL_EMAIL]', error.message);
    return false;
  }
}

exports.getDashboardStats = async (_req, res) => {
  try {
    const [totalOrganizations, schools, totalStudents] = await Promise.all([
      Schema.countDocuments({ role: 'org-admin' }),
      School.find({}).select('orgId').lean(),
      Schema.countDocuments({ role: 'student' }),
    ]);
    const totalSchools = schools.length;
    const networkedSchools = schools.filter((school) => (
      school.orgId !== null && school.orgId !== undefined && String(school.orgId).trim() !== ''
    )).length;
    return res.status(200).json({
      totalOrganizations,
      totalSchools,
      networkedSchools,
      independentSchools: totalSchools - networkedSchools,
      totalStudents,
    });
  } catch (error) {
    console.error('[SYSTEM_ADMIN_STATS]', error);
    return res.status(500).json({ message: 'Unable to load platform statistics.' });
  }
};

exports.getOrganizations = async (_req, res) => {
  try {
    const organizations = await Schema.find({ role: 'org-admin' })
      .select('_id name email orgName orgLogo orgAddress')
      .sort({ orgName: 1, name: 1 })
      .lean();
    const organizationIds = organizations.map((organization) => organization._id);
    const schools = organizationIds.length
      ? await School.find({ orgId: { $in: organizationIds } })
        .select('_id orgId name code')
        .sort({ name: 1 })
        .lean()
      : [];
    const counts = await getAccountCounts(schools.map((school) => school._id));
    const schoolsByOrganization = new Map();

    for (const school of schools) {
      const key = String(school.orgId);
      if (!schoolsByOrganization.has(key)) schoolsByOrganization.set(key, []);
      schoolsByOrganization.get(key).push(school);
    }

    const result = organizations.map((organization) => {
      const organizationSchools = schoolsByOrganization.get(String(organization._id)) || [];
      let studentCount = 0;
      let staffCount = 0;
      for (const school of organizationSchools) {
        const schoolCounts = counts.get(String(school._id));
        studentCount += schoolCounts?.students || 0;
        staffCount += schoolCounts?.staff || 0;
      }
      return {
        id: String(organization._id),
        name: organization.orgName || organization.name,
        adminName: organization.name,
        adminEmail: organization.email,
        address: organization.orgAddress || '',
        logo: organization.orgLogo || '',
        schoolCount: organizationSchools.length,
        studentCount,
        staffCount,
        schools: organizationSchools.map((school) => ({
          id: String(school._id),
          name: school.name,
          code: school.code,
        })),
      };
    });

    return res.status(200).json(result);
  } catch (error) {
    console.error('[SYSTEM_ADMIN_ORGANIZATIONS]', error);
    return res.status(500).json({ message: 'Unable to load organizations.' });
  }
};

exports.createOrganization = async (req, res) => {
  try {
    const body = req.body || {};
    const orgName = String(body.orgName || '').trim();
    const adminName = String(body.adminName || '').trim();
    const adminEmail = String(body.adminEmail || '').trim().toLowerCase();
    const orgAddress = String(body.orgAddress || '').trim();
    if (!orgName || !adminName || !isValidEmail(adminEmail)) {
      return res.status(400).json({ message: 'Organization name, administrator name, and a valid administrator email are required.' });
    }
    if (orgName.length > 200 || orgAddress.length > 500 || adminName.length > 120) {
      return res.status(400).json({ message: 'One or more organization fields exceed the allowed length.' });
    }
    if (await Schema.findOne({ email: adminEmail }).select('_id')) {
      return res.status(409).json({ message: 'An account already uses this administrator email.' });
    }

    const rawPassword = makeTemporaryPassword();
    const organization = new Schema({
      name: adminName,
      email: adminEmail,
      password: await bcrypt.hash(rawPassword, 12),
      role: 'org-admin',
      orgName,
      orgAddress,
      isActive: true,
      isVerified: true,
      authMethods: ['password'],
    });
    await organization.save();

    const emailSent = await sendTemporaryCredentials(
      adminEmail,
      'Your SomeshaKakuma organization administrator account',
      adminName,
      rawPassword
    );
    return res.status(201).json({
      message: emailSent
        ? 'Organization and administrator created; login credentials were emailed.'
        : 'Organization and administrator created, but credential email could not be sent.',
      organization: {
        id: String(organization._id),
        name: organization.orgName,
        adminName: organization.name,
        adminEmail: organization.email,
      },
    });
  } catch (error) {
    console.error('[SYSTEM_ADMIN_CREATE_ORGANIZATION]', error);
    return res.status(500).json({ message: 'Unable to create the organization.' });
  }
};

exports.getSchools = async (_req, res) => {
  try {
    const schools = await School.find({})
      .select('_id name code address orgId')
      .sort({ name: 1 })
      .lean();
    const schoolIds = schools.map((school) => school._id);
    const organizationIds = [...new Set(schools
      .map((school) => String(school.orgId?._id || school.orgId || ''))
      .filter((id) => mongoose.isValidObjectId(id)))];
    const [admins, counts] = await Promise.all([
      schoolIds.length
        ? Schema.find({ schoolId: { $in: schoolIds }, role: 'sch-admin' })
          .select('name email schoolId')
          .sort({ createdAt: 1 })
          .lean()
        : [],
      getAccountCounts(schoolIds),
    ]);
    const organizations = organizationIds.length
      ? await Schema.find({ _id: { $in: organizationIds }, role: 'org-admin' })
        .select('_id name orgName')
        .lean()
      : [];
    const organizationById = new Map(organizations.map((organization) => [
      String(organization._id),
      organization,
    ]));
    const adminBySchool = new Map();
    for (const admin of admins) {
      const key = String(admin.schoolId);
      if (!adminBySchool.has(key)) adminBySchool.set(key, admin);
    }

    const result = schools.map((school) => {
      const organizationId = school.orgId?._id || school.orgId;
      const countsForSchool = counts.get(String(school._id)) || { students: 0, staff: 0 };
      const admin = adminBySchool.get(String(school._id));
      const organization = organizationById.get(String(organizationId || ''));
      return {
        id: String(school._id),
        name: school.name,
        code: school.code,
        address: school.address || '',
        isIndependent: !organizationId,
        organization: organizationId
          ? {
            id: String(organizationId),
            name: organization?.orgName || organization?.name || 'Organization unavailable',
          }
          : null,
        schAdmin: admin ? { name: admin.name, email: admin.email } : null,
        studentCount: countsForSchool.students,
        staffCount: countsForSchool.staff,
      };
    });
    return res.status(200).json(result);
  } catch (error) {
    console.error('[SYSTEM_ADMIN_SCHOOLS]', error);
    return res.status(500).json({ message: 'Unable to load schools.' });
  }
};

exports.createSchool = async (req, res) => {
  let school;
  try {
    const body = req.body || {};
    const schoolName = String(body.schoolName || '').trim();
    const schoolCode = String(body.schoolCode || '').trim().toUpperCase();
    const address = String(body.address || '').trim();
    const adminName = String(body.adminName || '').trim();
    const adminEmail = String(body.adminEmail || '').trim().toLowerCase();
    const orgId = body.orgId ? String(body.orgId).trim() : null;
    if (!schoolName || !schoolCode || !adminName || !isValidEmail(adminEmail)) {
      return res.status(400).json({ message: 'School name, school code, administrator name, and a valid administrator email are required.' });
    }
    if (schoolName.length > 200 || schoolCode.length > 40 || address.length > 500 || adminName.length > 120) {
      return res.status(400).json({ message: 'One or more school fields exceed the allowed length.' });
    }
    if (orgId && !mongoose.isValidObjectId(orgId)) {
      return res.status(400).json({ message: 'Organization ID is invalid.' });
    }
    if (orgId && !(await Schema.findOne({ _id: orgId, role: 'org-admin' }).select('_id'))) {
      return res.status(400).json({ message: 'Organization was not found.' });
    }
    const [existingSchool, existingAccount] = await Promise.all([
      School.findOne({ code: new RegExp(`^${escapeRegex(schoolCode)}$`, 'i') }).select('_id'),
      Schema.findOne({ email: adminEmail }).select('_id'),
    ]);
    if (existingSchool) return res.status(409).json({ message: 'School code is already in use.' });
    if (existingAccount) return res.status(409).json({ message: 'An account already uses this administrator email.' });

    school = new School({ name: schoolName, code: schoolCode, address, orgId });
    await school.save();

    const rawPassword = makeTemporaryPassword();
    const admin = new Schema({
      name: adminName,
      email: adminEmail,
      password: await bcrypt.hash(rawPassword, 12),
      role: 'sch-admin',
      schoolId: school._id,
      orgId,
      isActive: true,
      isVerified: true,
      authMethods: ['password'],
    });
    await admin.save();

    const emailSent = await sendTemporaryCredentials(
      adminEmail,
      'Your SomeshaKakuma school administrator account',
      adminName,
      rawPassword
    );
    return res.status(201).json({
      message: emailSent
        ? 'School and administrator created; login credentials were emailed.'
        : 'School and administrator created, but credential email could not be sent.',
      school: {
        id: String(school._id),
        name: school.name,
        code: school.code,
        address: school.address,
        orgId: orgId ? String(orgId) : null,
      },
    });
  } catch (error) {
    if (school?._id) {
      try {
        await School.deleteOne({ _id: school._id });
      } catch (rollbackError) {
        console.error('[SYSTEM_ADMIN_CREATE_SCHOOL_ROLLBACK]', rollbackError);
      }
    }
    console.error('[SYSTEM_ADMIN_CREATE_SCHOOL]', error);
    return res.status(500).json({ message: 'Unable to create the school and administrator.' });
  }
};
