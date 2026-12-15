const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const createSampleXlsx = require('../test-support/createSampleXlsx');
const { makeStagingFilename } = require('../middleware/studentImportUpload');
const {
  parseImportFile,
  suggestMapping,
  validateMapping,
  prepareImportRows,
} = require('../services/studentImportService');

test('student import parses XLSX and suggests field mappings', async (t) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'student-import-xlsx-'));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, makeStagingFilename('students.xlsx'));
  createSampleXlsx(filePath, [
    ['Full name', 'Admission number', 'Class', 'Stream', 'Guardian name', 'Guardian phone'],
    ['Amina Student', 'ADM-001', 'Form 1', 'East', 'Parent One', '+254700000001'],
  ]);

  const rows = await parseImportFile({
    originalname: 'students.xlsx',
    path: filePath,
  });
  const mapping = suggestMapping(Object.keys(rows[0].values), 'student');

  assert.equal(rows.length, 1);
  assert.equal(mapping.name, 'Full name');
  assert.equal(mapping.admissionNumber, 'Admission number');
  assert.deepEqual(validateMapping(mapping, Object.keys(rows[0].values), 'student'), mapping);
});

test('student import validates class/stream and duplicate admission numbers', () => {
  const rows = [{
    rowNumber: 2,
    values: {
      Name: 'Amina',
      'Admission number': 'ADM-001',
      Class: 'Form 1',
      Stream: 'East',
      'Guardian name': 'Parent',
      'Guardian phone': '+254700000001',
    },
  }];
  const mapping = {
    name: 'Name',
    admissionNumber: 'Admission number',
    className: 'Class',
    streamName: 'Stream',
    guardianName: 'Guardian name',
    guardianPhone: 'Guardian phone',
  };
  const prepared = prepareImportRows({
    type: 'student',
    rows,
    mapping,
    classes: [{ _id: 'class-1', name: 'Form 1' }],
    streams: [{ _id: 'stream-1', classId: 'class-1', name: 'East' }],
    existingAdmissionNumbers: new Set(['ADM-001']),
  });

  assert.equal(prepared[0].status, 'invalid');
  assert.match(prepared[0].errors.join(' '), /Admission number already exists/);
  assert.equal(prepared[0].payload, null);
});

test('staff import rejects unsupported roles and duplicate emails', () => {
  const rows = [
    { rowNumber: 2, values: { Name: 'One', Email: 'one@example.test', Role: 'system-admin' } },
    { rowNumber: 3, values: { Name: 'Two', Email: 'one@example.test', Role: 'instructor' } },
  ];
  const mapping = { name: 'Name', email: 'Email', role: 'Role' };
  const prepared = prepareImportRows({
    type: 'staff',
    rows,
    mapping,
    existingEmails: new Set(['one@example.test']),
  });

  assert.equal(prepared[0].status, 'invalid');
  assert.match(prepared[0].errors.join(' '), /Role must be/);
  assert.equal(prepared[1].status, 'invalid');
  assert.match(prepared[1].errors.join(' '), /Email already exists/);
});
