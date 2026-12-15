const fs = require('fs');
const path = require('path');
const OfficeParser = require('officeparser');
const { parseCsvText } = require('./csvSourceParser');

const MAX_IMPORT_ROWS = 5000;
const MAX_IMPORT_COLUMNS = 100;
const MAX_IMPORT_CELL_CHARACTERS = 5000;

const STUDENT_FIELDS = [
  { key: 'name', label: 'Full name', required: true },
  { key: 'admissionNumber', label: 'Admission number', required: true },
  { key: 'className', label: 'Class', required: true },
  { key: 'streamName', label: 'Stream', required: true },
  { key: 'guardianName', label: 'Guardian name', required: true },
  { key: 'guardianPhone', label: 'Guardian phone', required: true },
  { key: 'dateOfBirth', label: 'Date of birth' },
  { key: 'gender', label: 'Gender' },
  { key: 'nationality', label: 'Nationality' },
  { key: 'admissionDate', label: 'Admission date' },
  { key: 'guardianEmail', label: 'Guardian email' },
  { key: 'guardianRelationship', label: 'Guardian relationship' },
  { key: 'studentPhone', label: 'Student phone' },
  { key: 'personalEmail', label: 'Personal email' },
  { key: 'medicalCondition', label: 'Medical condition / support needs' },
  { key: 'medicalRecommendation', label: 'Medical recommendation' },
];

const STAFF_FIELDS = [
  { key: 'name', label: 'Full name', required: true },
  { key: 'email', label: 'Email', required: true },
  { key: 'role', label: 'Role', required: true },
  { key: 'phone', label: 'Phone' },
  { key: 'department', label: 'Department' },
  { key: 'location', label: 'Location' },
  { key: 'bio', label: 'Bio' },
];

const FIELD_ALIASES = {
  name: ['name', 'fullname', 'studentname', 'staffname', 'membername'],
  admissionNumber: ['admissionnumber', 'admissionno', 'admission', 'registrationnumber', 'regno', 'studentid'],
  className: ['class', 'classname', 'form', 'formname'],
  streamName: ['stream', 'streamname', 'section', 'classstream'],
  guardianName: ['guardianname', 'parentname', 'guardian', 'parent'],
  guardianPhone: ['guardianphone', 'parentphone', 'guardiantelephone', 'guardianmobile', 'phone'],
  dateOfBirth: ['dateofbirth', 'dob', 'birthdate'],
  gender: ['gender', 'sex'],
  nationality: ['nationality', 'country'],
  admissionDate: ['admissiondate', 'enrolmentdate', 'enrollmentdate', 'dateadmitted'],
  guardianEmail: ['guardianemail', 'parentemail'],
  guardianRelationship: ['guardianrelationship', 'parentrelationship', 'relationship'],
  studentPhone: ['studentphone', 'studentmobile', 'learnerphone'],
  personalEmail: ['personalemail', 'studentemail', 'email'],
  medicalCondition: ['medicalcondition', 'specialneeds', 'supportneeds', 'condition'],
  medicalRecommendation: ['medicalrecommendation', 'recommendation', 'medicalnotes'],
  email: ['email', 'workemail', 'staffemail', 'username'],
  role: ['role', 'accounttype', 'usertype'],
  phone: ['phone', 'staffphone', 'mobile', 'telephone'],
  department: ['department', 'departmentname', 'unit'],
  location: ['location', 'office', 'worklocation'],
  bio: ['bio', 'description', 'notes'],
};

function importError(message, statusCode = 400, code = 'STUDENT_IMPORT_INVALID') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function normalizeHeader(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function fieldsForType(type) {
  return type === 'staff' ? STAFF_FIELDS : STUDENT_FIELDS;
}

function suggestMapping(headers, type) {
  const normalizedHeaders = new Map(headers.map((header) => [normalizeHeader(header), header]));
  const mapping = {};
  for (const field of fieldsForType(type)) {
    const aliases = FIELD_ALIASES[field.key] || [field.key.toLowerCase()];
    const match = aliases.find((alias) => normalizedHeaders.has(alias));
    if (match) mapping[field.key] = normalizedHeaders.get(match);
  }
  return mapping;
}

function validateMapping(mapping, headers, type) {
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) {
    throw importError('Provide a field mapping object.');
  }
  const available = new Set(headers);
  const used = new Set();
  const normalized = {};
  const allowed = new Set(fieldsForType(type).map((field) => field.key));
  for (const [field, header] of Object.entries(mapping)) {
    if (!allowed.has(field)) throw importError(`Unsupported import field: ${field}.`);
    if (header === '' || header === undefined || header === null) continue;
    if (typeof header !== 'string' || !available.has(header)) {
      throw importError(`Mapped column "${header}" is not present in the uploaded file.`);
    }
    if (used.has(header)) throw importError(`Column "${header}" is mapped to more than one field.`);
    used.add(header);
    normalized[field] = header;
  }
  const missing = fieldsForType(type).filter((field) => field.required && !normalized[field.key]);
  if (missing.length) {
    throw importError(`Map required fields: ${missing.map((field) => field.label).join(', ')}.`);
  }
  return normalized;
}

function normalizeImportValue(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if (typeof value.text === 'string') return value.text.trim();
    if (typeof value.result === 'string' || typeof value.result === 'number') return String(value.result).trim();
    if (Array.isArray(value.richText)) return value.richText.map((item) => item.text || '').join('').trim();
  }
  return String(value).trim();
}

function rowsFromCsv(parsed) {
  if (parsed.headers.length > MAX_IMPORT_COLUMNS) {
    throw importError(`The import file has more than ${MAX_IMPORT_COLUMNS} columns.`);
  }
  if (parsed.records.length > MAX_IMPORT_ROWS) {
    throw importError(`The import file has more than ${MAX_IMPORT_ROWS} rows.`, 413, 'STUDENT_IMPORT_ROW_LIMIT');
  }
  return parsed.records.map((record, index) => {
    const values = {};
    parsed.headers.forEach((header, columnIndex) => {
      const value = normalizeImportValue(record[columnIndex]);
      if (value.length > MAX_IMPORT_CELL_CHARACTERS) {
        throw importError(`A value in column "${header}" exceeds ${MAX_IMPORT_CELL_CHARACTERS} characters.`);
      }
      values[header] = value;
    });
    return { rowNumber: index + 2, values };
  });
}

async function parseImportFile(file) {
  const extension = path.extname(file.originalname || '').toLowerCase();
  if (extension === '.csv') {
    const buffer = await fs.promises.readFile(file.path);
    if (buffer.includes(0)) throw importError('The CSV file contains binary data.');
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch (_error) {
      throw importError('The CSV file is not valid UTF-8.');
    }
    return rowsFromCsv(parseCsvText(text));
  }
  if (extension === '.xlsx') {
    const document = await OfficeParser.parseOffice(file.path, {
      extractAttachments: false,
      decompressionLimits: {
        maxUncompressedBytes: 50 * 1024 * 1024,
        maxZipEntries: 1000,
        maxTableCells: 100000,
      },
    });
    const converted = await document.to('csv', { csvDelimiter: ',' });
    const csv = typeof converted.value === 'string'
      ? converted.value
      : Buffer.from(converted.value).toString('utf8');
    return rowsFromCsv(parseCsvText(csv));
  }
  throw importError('Use a .xlsx or .csv file for user import.');
}

function headersFromRows(rows) {
  const headers = [];
  const seen = new Set();
  for (const row of rows) {
    for (const header of Object.keys(row.values)) {
      if (!seen.has(header)) {
        seen.add(header);
        headers.push(header);
      }
    }
  }
  return headers;
}

function rowValue(row, mapping, field) {
  const header = mapping[field];
  return header ? normalizeImportValue(row.values[header]) : '';
}

function parseDate(value, label) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw importError(`${label} must use YYYY-MM-DD format.`);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw importError(`${label} is not a valid date.`);
  }
  return date;
}

function normalizedName(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function buildLookup(items, nameField = 'name') {
  return new Map(items.map((item) => [normalizedName(item[nameField]), item]));
}

function prepareImportRows({
  type,
  rows,
  mapping,
  classes = [],
  streams = [],
  existingAdmissionNumbers = new Set(),
  existingEmails = new Set(),
}) {
  const fields = fieldsForType(type);
  const seenAdmissions = new Set();
  const seenEmails = new Set();
  const classLookup = buildLookup(classes);
  const streamLookup = new Map();
  for (const stream of streams) {
    streamLookup.set(`${String(stream.classId)}|${normalizedName(stream.name)}`, stream);
  }
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  return rows.map((row) => {
    const errors = [];
    const payload = {};
    for (const field of fields) {
      payload[field.key] = rowValue(row, mapping, field.key);
    }
    for (const field of fields.filter((item) => item.required)) {
      if (!payload[field.key]) errors.push(`${field.label} is required.`);
    }

    if (type === 'student') {
      const admission = payload.admissionNumber;
      if (admission && (existingAdmissionNumbers.has(admission) || seenAdmissions.has(admission))) {
        errors.push('Admission number already exists in this school or this import.');
      }
      if (admission) seenAdmissions.add(admission);

      const parentClass = classLookup.get(normalizedName(payload.className));
      if (payload.className && !parentClass) errors.push(`Class "${payload.className}" was not found.`);
      const stream = parentClass
        ? streamLookup.get(`${String(parentClass._id)}|${normalizedName(payload.streamName)}`)
        : null;
      if (payload.streamName && !stream) errors.push(`Stream "${payload.streamName}" was not found in the selected class.`);
      if (parentClass) payload.classId = parentClass._id;
      if (stream) payload.streamId = stream._id;

      try {
        payload.dateOfBirth = parseDate(payload.dateOfBirth, 'Date of birth');
        payload.admissionDate = parseDate(payload.admissionDate, 'Admission date');
      } catch (error) {
        errors.push(error.message);
      }
      if (payload.gender && !['Male', 'Female', 'Other', 'Prefer not to say'].includes(payload.gender)) {
        errors.push('Gender must be Male, Female, Other, or Prefer not to say.');
      }
      if (payload.guardianEmail && !emailPattern.test(payload.guardianEmail)) {
        errors.push('Guardian email is invalid.');
      }
      if (payload.personalEmail && !emailPattern.test(payload.personalEmail)) {
        errors.push('Personal email is invalid.');
      }
    } else {
      const email = payload.email.toLowerCase();
      payload.email = email;
      if (email && !emailPattern.test(email)) errors.push('Email is invalid.');
      if (email && (existingEmails.has(email) || seenEmails.has(email))) {
        errors.push('Email already exists in this school or this import.');
      }
      if (email) seenEmails.add(email);
      if (payload.role && !['instructor', 'finance', 'librarian', 'academic'].includes(payload.role.toLowerCase())) {
        errors.push('Role must be instructor, finance, librarian, or academic.');
      } else if (payload.role) {
        payload.role = payload.role.toLowerCase();
      }
    }

    return {
      rowNumber: row.rowNumber,
      status: errors.length ? 'invalid' : 'valid',
      errors,
      payload: errors.length ? null : payload,
      preview: Object.fromEntries(fields.map((field) => [field.key, payload[field.key]])),
    };
  });
}

module.exports = {
  MAX_IMPORT_ROWS,
  MAX_IMPORT_COLUMNS,
  MAX_IMPORT_CELL_CHARACTERS,
  STUDENT_FIELDS,
  STAFF_FIELDS,
  fieldsForType,
  suggestMapping,
  validateMapping,
  parseImportFile,
  headersFromRows,
  prepareImportRows,
};
