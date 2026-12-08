const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

process.env.DOCUMENT_SIGNING_SECRET = 'test-document-signing-secret-for-unit-tests';

const { HASH_PATTERN, generateVerificationCode } = require('../services/documentVerificationService');
const { createReportCardPdf } = require('../services/reportCardPdfService');

test('verification codes are unique, URL-safe, and exactly eight characters', () => {
  const first = generateVerificationCode('school-alpha');
  const second = generateVerificationCode('school-alpha');
  const otherSchool = generateVerificationCode('school-beta');

  assert.match(first, HASH_PATTERN);
  assert.match(second, HASH_PATTERN);
  assert.notEqual(first, second);
  assert.match(otherSchool, HASH_PATTERN);
  assert.equal(first.length, 8);
  assert.equal(second.length, 8);
  assert.doesNotMatch('SK-0123456789ABCDEF0123456789ABCDEF', HASH_PATTERN);
});

test('report card output is a readable, multi-page PDF with its verification code', async () => {
  const verificationCode = 'ABCD2345';
  const report = {
    student: {
      name: 'Jordan Student',
      studentId: 'ST-204',
      className: 'Form 2',
      streamName: 'North',
      gender: 'Female',
    },
    scores: Array.from({ length: 48 }, (_, index) => ({
      subject: `Subject ${index + 1}`,
      marks: 70 + (index % 20),
      maxMarks: 100,
      percentage: 70 + (index % 20),
      grade: 'ME',
      points: 3,
    })),
    metrics: {
      totalMarks: 3600,
      maxMarks: 4800,
      percentage: 75,
      overallGrade: 'ME',
      classRank: 3,
      streamRank: 2,
      attendance: { total: 40, present: 38, absent: 2, rate: 95 },
    },
  };
  const exam = { title: 'Term Two Assessment', academicYear: '2026', term: 'Term 2' };
  const template = {
    name: 'Blue and gold',
    config: { primaryColor: '#123456', accentColor: '#d4af37', reportTitle: 'LEARNER REPORT' },
    sections: [
      { title: 'STUDENT INFORMATION', kind: 'fields', cells: [{ fields: [{ key: 'studentName', label: 'Student name' }] }] },
      {
        title: 'SUBJECT RESULTS',
        kind: 'scores',
        columns: [
          { key: 'subject', label: 'Subject', visible: true },
          { key: 'marks', label: 'Marks', visible: true },
          { key: 'grade', label: 'Grade', visible: true },
        ],
      },
      { title: 'PERFORMANCE', kind: 'metrics', cells: [{ fields: [{ key: 'percentage', label: 'Average' }] }] },
    ],
  };
  const pdf = await createReportCardPdf({
    report,
    exam,
    school: { name: 'Sample School', address: 'School Road' },
    template,
    verification: {
      verificationCode,
      verificationUrl: `https://school.example/?verify=${verificationCode}`,
      issuedAt: new Date('2026-10-10T00:00:00.000Z'),
    },
  });

  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const standardFontPath = path.resolve(
    path.dirname(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')),
    '..',
    '..',
    'standard_fonts',
  );
  const parsed = await pdfjs.getDocument({
    data: new Uint8Array(pdf),
    standardFontDataUrl: pathToFileURL(`${standardFontPath}${path.sep}`).href,
  }).promise;
  assert.ok(parsed.numPages > 1);
  const extractedPages = await Promise.all(
    Array.from({ length: parsed.numPages }, async (_, index) => {
      const page = await parsed.getPage(index + 1);
      const content = await page.getTextContent();
      return content.items.map((item) => item.str).join(' ');
    }),
  );
  const extractedText = extractedPages.join(' ');
  assert.match(extractedText, /LEARNER REPORT/);
  assert.match(extractedText, /Jordan Student/);
  assert.match(extractedText, new RegExp(verificationCode));
  assert.match(extractedText, /OFFICIAL VERIFIED DOCUMENT/);
  const lastPage = await parsed.getPage(parsed.numPages);
  const operators = await lastPage.getOperatorList();
  assert.ok(
    operators.fnArray.includes(pdfjs.OPS.paintImageXObject)
      || operators.fnArray.includes(pdfjs.OPS.paintImageXObjectRepeat),
    'the verification QR should be embedded as a PDF image',
  );
});
