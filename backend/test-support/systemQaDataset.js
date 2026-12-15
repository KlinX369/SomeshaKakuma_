const mongoose = require('mongoose');

const Staff = require('../models/Schema');
const School = require('../models/School');
const Class = require('../models/Class');
const ClassStream = require('../models/ClassStream');
const Subject = require('../models/Subject');
const ClassSubject = require('../models/ClassSubject');
const Topic = require('../models/Topic');
const Material = require('../models/Material');
const Assignment = require('../models/Assignment');
const Book = require('../models/Book');
const Fee = require('../models/Fee');
const FeeStructure = require('../models/FeeStructure');
const Transaction = require('../models/Transaction');
const Payment = require('../models/Payment');
const Announcement = require('../models/Announcement');
const Exam = require('../models/Exam');
const Result = require('../models/Result');
const PlatformCourse = require('../models/PlatformCourse');
const PlatformCourseLesson = require('../models/PlatformCourseLesson');
const PlatformCourseAssignment = require('../models/PlatformCourseAssignment');
const PlatformCourseEnrollment = require('../models/PlatformCourseEnrollment');
const PlatformCourseGenerationDraft = require('../models/PlatformCourseGenerationDraft');

const RECORD_COUNT = 10;
const ROLES = [
  'student',
  'instructor',
  'sch-admin',
  'org-admin',
  'system-admin',
  'finance',
  'librarian',
  'academic',
  'individual',
];

function makeRecords(Model, factory) {
  return Array.from({ length: RECORD_COUNT }, (_, index) => new Model(factory(index)));
}

function createSystemQaDataset() {
  const schoolIds = Array.from({ length: RECORD_COUNT }, () => new mongoose.Types.ObjectId());
  const accountsByRole = Object.fromEntries(ROLES.map((role) => [
    role,
    makeRecords(Staff, (index) => {
      const schoolScoped = !['org-admin', 'system-admin', 'individual'].includes(role);
      return {
        email: `qa-${role}-${String(index + 1).padStart(2, '0')}@example.test`,
        name: `QA ${role} ${index + 1}`,
        role,
        schoolId: schoolScoped ? schoolIds[index] : null,
        orgId: schoolScoped ? undefined : null,
        studentId: role === 'student' ? `QA-STU-${String(index + 1).padStart(4, '0')}` : '',
        isVerified: true,
        isActive: true,
      };
    }),
  ]));

  const schools = makeRecords(School, (index) => ({
    _id: schoolIds[index],
    name: `QA Test School ${index + 1}`,
    code: `QA-SCH-${String(index + 1).padStart(3, '0')}`,
    orgId: accountsByRole['org-admin'][index]._id,
    emailDomain: 'example.test',
  }));
  const classes = makeRecords(Class, (index) => ({
    schoolId: schools[index]._id,
    name: `QA Form ${index + 1}`,
  }));
  const streams = makeRecords(ClassStream, (index) => ({
    schoolId: schools[index]._id,
    classId: classes[index]._id,
    name: `QA Stream ${index + 1}`,
  }));
  const subjects = makeRecords(Subject, (index) => ({
    schoolId: schools[index]._id,
    name: `QA Subject ${index + 1}`,
    code: `QAS${String(index + 1).padStart(3, '0')}`,
  }));

  accountsByRole.student.forEach((student, index) => {
    student.classId = classes[index]._id;
    student.streamId = streams[index]._id;
    student.orgId = accountsByRole['org-admin'][index]._id;
  });
  for (const role of ['instructor', 'sch-admin', 'finance', 'librarian', 'academic']) {
    accountsByRole[role].forEach((account, index) => {
      account.orgId = accountsByRole['org-admin'][index]._id;
    });
  }

  const classSubjects = makeRecords(ClassSubject, (index) => ({
    schoolId: schools[index]._id,
    classStreamId: streams[index]._id,
    subjectId: subjects[index]._id,
    instructorId: accountsByRole.instructor[index]._id,
  }));
  const topics = makeRecords(Topic, (index) => ({
    schoolId: schools[index]._id,
    classSubjectId: classSubjects[index]._id,
    instructorId: accountsByRole.instructor[index]._id,
    title: `QA Topic ${index + 1}`,
  }));
  const materials = makeRecords(Material, (index) => ({
    schoolId: schools[index]._id,
    topicId: topics[index]._id,
    instructorId: accountsByRole.instructor[index]._id,
    kind: 'document',
    title: `QA PDF Resource ${index + 1}`,
    fileUrl: `https://example.test/resources/qa-${index + 1}.pdf`,
    fileName: `qa-resource-${index + 1}.pdf`,
    mimeType: 'application/pdf',
  }));
  const assignments = makeRecords(Assignment, (index) => ({
    schoolId: schools[index]._id,
    topicId: topics[index]._id,
    instructorId: accountsByRole.instructor[index]._id,
    title: `QA Assignment ${index + 1}`,
    questions: [{
      type: 'short_answer',
      text: `QA question ${index + 1}`,
      points: 10,
    }],
  }));
  const books = makeRecords(Book, (index) => ({
    schoolId: schools[index]._id,
    title: `QA Library Book ${index + 1}`,
    author: 'QA Author',
    totalCopies: 10,
    availableCopies: 10,
    addedBy: accountsByRole.librarian[index]._id,
  }));
  const fees = makeRecords(Fee, (index) => ({
    schoolId: schools[index]._id,
    studentId: accountsByRole.student[index]._id,
    academicYear: '2026',
    term: 'Term 1',
    totalAmount: 1000,
  }));
  const feeStructures = makeRecords(FeeStructure, (index) => ({
    schoolId: schools[index]._id,
    academicYear: '2026',
    term: 'Term 1',
    classId: classes[index]._id,
    streamId: streams[index]._id,
    lineItems: [{ category: 'school-fee', label: 'QA tuition', amount: 1000 }],
    createdBy: accountsByRole.finance[index]._id,
  }));
  const transactions = makeRecords(Transaction, (index) => ({
    schoolId: schools[index]._id,
    studentId: accountsByRole.student[index]._id,
    type: 'Fee',
    amount: 1000,
    method: 'Cash',
    description: 'QA-only fee transaction',
    receiptNo: `QA-REC-${String(index + 1).padStart(4, '0')}`,
    createdBy: accountsByRole.finance[index]._id,
  }));
  const payments = makeRecords(Payment, (index) => ({
    schoolId: schools[index]._id,
    studentId: accountsByRole.student[index]._id,
    amount: 1000,
    phone: '0000000000',
    purpose: 'QA-only payment; no payment provider is called',
  }));
  const announcements = makeRecords(Announcement, (index) => ({
    title: `QA Announcement ${index + 1}`,
    content: 'Synthetic announcement for isolated automated tests.',
    createdBy: accountsByRole['sch-admin'][index]._id,
    orgId: accountsByRole['org-admin'][index]._id,
    schoolId: schools[index]._id,
  }));
  const exams = makeRecords(Exam, (index) => ({
    schoolId: schools[index]._id,
    title: `QA Exam ${index + 1}`,
    academicYear: '2026',
    term: 'Term 1',
    classStreams: [streams[index]._id],
    date: new Date('2026-10-01T09:00:00.000Z'),
    createdBy: accountsByRole['sch-admin'][index]._id,
  }));
  const results = makeRecords(Result, (index) => ({
    schoolId: schools[index]._id,
    examId: exams[index]._id,
    studentId: accountsByRole.student[index]._id,
    subjectId: subjects[index]._id,
    classStreamId: streams[index]._id,
    instructorId: accountsByRole.instructor[index]._id,
    marksObtained: 80,
    grade: 'A',
  }));
  const platformCourses = makeRecords(PlatformCourse, (index) => ({
    code: `QA${String(index + 1).padStart(6, '0')}`,
    title: `QA Online Course ${index + 1}`,
    category: 'QA',
    createdBy: accountsByRole['system-admin'][index]._id,
  }));
  const platformLessons = makeRecords(PlatformCourseLesson, (index) => ({
    courseId: platformCourses[index]._id,
    title: `QA PDF Lesson ${index + 1}`,
    kind: 'pdf',
    filePath: `qa-fixtures/course-${index + 1}.pdf`,
    fileName: `qa-course-${index + 1}.pdf`,
    mimeType: 'application/pdf',
  }));
  const platformAssignments = makeRecords(PlatformCourseAssignment, (index) => ({
    courseId: platformCourses[index]._id,
    title: `QA Online Assignment ${index + 1}`,
    maxScore: 10,
    passMark: 5,
  }));
  const platformEnrollments = makeRecords(PlatformCourseEnrollment, (index) => ({
    courseId: platformCourses[index]._id,
    learnerId: accountsByRole.individual[index]._id,
  }));
  const generationDrafts = makeRecords(PlatformCourseGenerationDraft, (index) => ({
    createdBy: accountsByRole['system-admin'][index]._id,
    status: 'review_ready',
    metadata: {
      title: `QA CSV Course ${index + 1}`,
      certificateFee: 100,
    },
    sources: [{
      sourceId: `qa-csv-${index + 1}`,
      fileName: `qa-course-${index + 1}.csv`,
      mimeType: 'text/csv',
      fileSize: 128,
      filePath: `qa-fixtures/course-${index + 1}.csv`,
    }],
  }));

  return {
    accountsByRole,
    entities: {
      students: accountsByRole.student,
      schools,
      classes,
      streams,
      subjects,
      classSubjects,
      topics,
      materials,
      assignments,
      books,
      fees,
      feeStructures,
      transactions,
      payments,
      announcements,
      exams,
      results,
      platformCourses,
      platformLessons,
      platformAssignments,
      platformEnrollments,
      generationDrafts,
    },
  };
}

module.exports = {
  RECORD_COUNT,
  ROLES,
  createSystemQaDataset,
};
