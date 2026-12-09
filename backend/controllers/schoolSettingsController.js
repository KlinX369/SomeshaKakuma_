const fs = require('fs');
const School = require('../models/School');
const { hasValidFileSignature } = require('../middleware/upload');

const TERM_VALUES = new Set(['', 'term1', 'term2', 'term3']);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_DOMAIN_PATTERN = /^(?=.{1,120}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const ACADEMIC_YEAR_PATTERN = /^\d{4}(?:-\d{4})?$/;

function assertSchoolAdmin(req) {
  if (req.user?.role !== 'sch-admin' || !req.user.schoolId) {
    const error = new Error('School administrator access is required.');
    error.statusCode = 403;
    throw error;
  }
}

function parseDate(value, label) {
  if (value === '' || value === null) return null;
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) {
    const error = new Error(`${label} must use YYYY-MM-DD format.`);
    error.statusCode = 400;
    throw error;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    const error = new Error(`${label} is not a valid date.`);
    error.statusCode = 400;
    throw error;
  }
  return date;
}

function validateTimezone(value) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
  } catch (_error) {
    const error = new Error('Choose a valid IANA timezone.');
    error.statusCode = 400;
    throw error;
  }
}

function isLocalUploadedLogo(logoUrl, req) {
  if (process.env.NODE_ENV === 'production' || logoUrl.protocol !== 'http:') return false;
  const schoolId = String(req.user.schoolId || '');
  if (!new RegExp(`^/uploads/school-logos/${schoolId}/[a-zA-Z0-9._-]+$`).test(logoUrl.pathname)) return false;
  if (logoUrl.search || logoUrl.hash || !['localhost', '127.0.0.1', '::1'].includes(logoUrl.hostname)) return false;
  const configuredOrigin = process.env.BACKEND_URL
    ? new URL(process.env.BACKEND_URL).origin
    : `${req.protocol}://${req.get('host')}`;
  return logoUrl.origin === configuredOrigin;
}

function serializeSchool(school) {
  return {
    name: school.name,
    code: school.code,
    address: school.address || '',
    phone: school.phone || '',
    logo: school.logo || '',
    emailDomain: school.emailDomain || '',
    settings: {
      academicYear: school.settings?.academicYear || '',
      currentTerm: school.settings?.currentTerm || '',
      termStartDate: school.settings?.termStartDate ? school.settings.termStartDate.toISOString().slice(0, 10) : '',
      termEndDate: school.settings?.termEndDate ? school.settings.termEndDate.toISOString().slice(0, 10) : '',
      timezone: school.settings?.timezone || 'Africa/Nairobi',
    },
  };
}

async function findSchool(req) {
  const school = await School.findById(req.user.schoolId);
  if (!school) {
    const error = new Error('School not found.');
    error.statusCode = 404;
    throw error;
  }
  return school;
}

exports.getSchoolSettings = async (req, res) => {
  try {
    assertSchoolAdmin(req);
    const school = await findSchool(req);
    return res.json({ school: serializeSchool(school) });
  } catch (error) {
    if (error.statusCode === 500) console.error('[SCHOOL SETTINGS LOAD ERROR]', error);
    return res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : 'Unable to load school settings.',
    });
  }
};

exports.uploadSchoolLogo = async (req, res) => {
  const removeUploadedFile = async () => {
    if (!req.file?.path) return;
    try {
      await fs.promises.unlink(req.file.path);
    } catch (error) {
      if (error.code !== 'ENOENT') console.error('[SCHOOL LOGO CLEANUP ERROR]', error);
    }
  };

  try {
    assertSchoolAdmin(req);
    if (!req.file) return res.status(400).json({ message: 'Choose a PNG, JPEG, or WebP logo image.' });
    if (!await hasValidFileSignature(req.file.path, req.file.mimetype)) {
      await removeUploadedFile();
      return res.status(400).json({ message: 'The uploaded file content is not a valid PNG, JPEG, or WebP image.' });
    }

    const school = await findSchool(req);
    const relativeUrl = `/uploads/school-logos/${req.user.schoolId}/${req.file.filename}`;
    const configuredBackendUrl = String(process.env.BACKEND_URL || '').trim();
    const origin = configuredBackendUrl
      ? new URL(configuredBackendUrl).origin
      : `${req.protocol}://${req.get('host')}`;
    school.logo = new URL(relativeUrl, origin).toString();
    await school.save();
    return res.status(200).json({ logo: school.logo, school: serializeSchool(school) });
  } catch (error) {
    await removeUploadedFile();
    if (error.statusCode === 500) console.error('[SCHOOL LOGO UPLOAD ERROR]', error);
    return res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : 'Unable to save the school logo.',
    });
  }
};

exports.updateSchoolSettings = async (req, res) => {
  try {
    assertSchoolAdmin(req);
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ message: 'A school settings object is required.' });
    }
    const allowedSchoolFields = new Set(['name', 'address', 'phone', 'logo', 'emailDomain', 'settings']);
    const unexpectedSchoolField = Object.keys(body).find((field) => !allowedSchoolFields.has(field));
    if (unexpectedSchoolField) {
      return res.status(400).json({ message: `Unsupported school setting: ${unexpectedSchoolField}.` });
    }

    const schoolUpdates = {};
    for (const [field, maximum] of [['name', 120], ['address', 500], ['phone', 40], ['logo', 2048], ['emailDomain', 120]]) {
      if (body[field] === undefined) continue;
      if (typeof body[field] !== 'string' || body[field].length > maximum) {
        return res.status(400).json({ message: `${field} must be a text value of at most ${maximum} characters.` });
      }
      schoolUpdates[field] = body[field].trim();
    }
    if (schoolUpdates.name !== undefined && !schoolUpdates.name) {
      return res.status(400).json({ message: 'School name cannot be empty.' });
    }
    if (schoolUpdates.phone && !/^[+0-9()\-\s]{6,40}$/.test(schoolUpdates.phone)) {
      return res.status(400).json({ message: 'Enter a valid school phone number.' });
    }
    if (schoolUpdates.emailDomain) {
      schoolUpdates.emailDomain = schoolUpdates.emailDomain.toLowerCase();
      if (!EMAIL_DOMAIN_PATTERN.test(schoolUpdates.emailDomain)) {
        return res.status(400).json({ message: 'Enter a valid email domain, such as school.example.' });
      }
    }
    if (schoolUpdates.logo) {
      let logoUrl;
      try {
        logoUrl = new URL(schoolUpdates.logo);
      } catch (_error) {
        return res.status(400).json({ message: 'Logo must be an HTTPS image URL.' });
      }
      if (logoUrl.protocol !== 'https:' && !isLocalUploadedLogo(logoUrl, req)) {
        return res.status(400).json({ message: 'Logo must be an HTTPS image URL.' });
      }
    }

    const settings = body.settings;
    const settingsUpdates = {};
    if (settings !== undefined) {
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
        return res.status(400).json({ message: 'School operational settings must be an object.' });
      }
      const allowedSettings = new Set(['academicYear', 'currentTerm', 'termStartDate', 'termEndDate', 'timezone']);
      const unexpectedSetting = Object.keys(settings).find((field) => !allowedSettings.has(field));
      if (unexpectedSetting) {
        return res.status(400).json({ message: `Unsupported operational setting: ${unexpectedSetting}.` });
      }
      if (settings.academicYear !== undefined) {
        if (typeof settings.academicYear !== 'string' || (settings.academicYear && !ACADEMIC_YEAR_PATTERN.test(settings.academicYear.trim()))) {
          return res.status(400).json({ message: 'Academic year must be a year such as 2026 or 2026-2027.' });
        }
        settingsUpdates.academicYear = settings.academicYear.trim();
      }
      if (settings.currentTerm !== undefined) {
        if (!TERM_VALUES.has(settings.currentTerm)) return res.status(400).json({ message: 'Choose a valid current term.' });
        settingsUpdates.currentTerm = settings.currentTerm;
      }
      if (settings.timezone !== undefined) {
        if (typeof settings.timezone !== 'string' || !settings.timezone.trim() || settings.timezone.length > 64) {
          return res.status(400).json({ message: 'Choose a valid IANA timezone.' });
        }
        settingsUpdates.timezone = settings.timezone.trim();
        validateTimezone(settingsUpdates.timezone);
      }
      if (settings.termStartDate !== undefined) settingsUpdates.termStartDate = parseDate(settings.termStartDate, 'Term start date');
      if (settings.termEndDate !== undefined) settingsUpdates.termEndDate = parseDate(settings.termEndDate, 'Term end date');
    }

    const school = await findSchool(req);
    if (settingsUpdates.termStartDate !== undefined || settingsUpdates.termEndDate !== undefined) {
      const currentStart = settingsUpdates.termStartDate !== undefined
        ? settingsUpdates.termStartDate
        : school.settings?.termStartDate;
      const currentEnd = settingsUpdates.termEndDate !== undefined
        ? settingsUpdates.termEndDate
        : school.settings?.termEndDate;
      if (currentStart && currentEnd && currentStart > currentEnd) {
        return res.status(400).json({ message: 'Term start date must be on or before the term end date.' });
      }
    }

    Object.assign(school, schoolUpdates);
    if (Object.keys(settingsUpdates).length) {
      school.settings = { ...(school.settings?.toObject?.() || school.settings || {}), ...settingsUpdates };
    }
    await school.save();
    return res.json({ school: serializeSchool(school) });
  } catch (error) {
    if (error.statusCode === 500) console.error('[SCHOOL SETTINGS SAVE ERROR]', error);
    return res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : 'Unable to save school settings.',
    });
  }
};
