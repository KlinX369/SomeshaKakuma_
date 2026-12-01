const mongoose = require('mongoose');
const Staff = require('../models/Schema');
const School = require('../models/School');
const ClassModel = require('../models/Class');
const ClassStream = require('../models/ClassStream');
const Exam = require('../models/Exam');
const Result = require('../models/Result');
const Attendance = require('../models/Attendance');
const GradingScale = require('../models/GradingScale');
const { sendReportEmail } = require('../utils/sendEmail');
const ReportTemplate = require('../models/ReportTemplate');
const { issueVerifiedDocument } = require('../services/documentVerificationService');
const { createReportCardPdf } = require('../services/reportCardPdfService');

const getSchoolId = (req) => {
  if (!req.user.schoolId) {
    const error = new Error('No school assigned to this admin.');
    error.statusCode = 403;
    throw error;
  }
  return req.user.schoolId;
};

const defaultScale = {
  ranges: [
    { min: 80, max: 100, grade: 'EE', points: 4 },
    { min: 60, max: 79, grade: 'ME', points: 3 },
    { min: 40, max: 59, grade: 'AE', points: 2 },
    { min: 0, max: 39, grade: 'BE', points: 1 },
  ],
};

const gradeForPercentage = (percentage, scale) => {
  const range = scale.ranges.find((item) => percentage >= item.min && percentage <= item.max);
  return range ? { grade: range.grade, points: range.points } : { grade: 'N/A', points: 0 };
};

const ensureObjectId = (value, label) => {
  if (!mongoose.isValidObjectId(value)) {
    const error = new Error(`${label} is invalid.`);
    error.statusCode = 400;
    throw error;
  }
};

const buildExamReportData = async (schoolId, examId, { classId, streamId } = {}) => {
  ensureObjectId(examId, 'Exam ID');
  const exam = await Exam.findOne({ _id: examId, schoolId }).lean();
  if (!exam) {
    const error = new Error('Exam not found.');
    error.statusCode = 404;
    throw error;
  }

  const streamQuery = { schoolId };
  if (exam.classStreams?.length) streamQuery._id = { $in: exam.classStreams };
  else if (exam.classes?.length) streamQuery.classId = { $in: exam.classes };

  if (classId) {
    ensureObjectId(classId, 'Class ID');
    const classExists = await ClassModel.exists({ _id: classId, schoolId });
    if (!classExists) {
      const error = new Error('Class not found.');
      error.statusCode = 404;
      throw error;
    }
    streamQuery.classId = classId;
  }

  if (streamId) {
    ensureObjectId(streamId, 'Stream ID');
    const streamExists = await ClassStream.findOne({ _id: streamId, schoolId, ...(classId ? { classId } : {}) })
      .select('_id classId')
      .lean();
    if (!streamExists) {
      const error = new Error('Stream not found for this school and class.');
      error.statusCode = 404;
      throw error;
    }
    if (streamQuery._id?.$in && !streamQuery._id.$in.some((id) => String(id) === String(streamId))) {
      const error = new Error('The selected stream is not included in this exam.');
      error.statusCode = 400;
      throw error;
    }
    streamQuery._id = streamId;
  }

  const [streams, gradingScale] = await Promise.all([
    ClassStream.find(streamQuery).populate('classId', 'name').sort({ name: 1 }).lean(),
    GradingScale.findOne({ schoolId, isActive: true }).lean(),
  ]);
  const streamIds = streams.map((stream) => stream._id);
  const students = streamIds.length
    ? await Staff.find({ schoolId, role: 'student', streamId: { $in: streamIds } })
      .select('name email studentId photoUrl avatar dateOfBirth gender guardianName guardianEmail guardianPhone classId streamId')
      .populate('classId', 'name')
      .populate('streamId', 'name')
      .sort({ name: 1 })
      .lean()
    : [];
  const studentIds = students.map((student) => student._id);

  const [results, attendance] = studentIds.length
    ? await Promise.all([
      Result.find({
        schoolId,
        examId: exam._id,
        studentId: { $in: studentIds },
        classStreamId: { $in: streamIds },
      })
        .populate('subjectId', 'name code')
        .lean(),
      Attendance.find({
        schoolId,
        streamId: { $in: streamIds },
        subjectId: null,
        date: { $lte: exam.date },
        'records.studentId': { $in: studentIds },
      }).select('records').lean(),
    ])
    : [[], []];

  const resultsByStudent = new Map();
  const studentIdSet = new Set(studentIds.map(String));
  results.forEach((result) => {
    const key = String(result.studentId);
    if (!resultsByStudent.has(key)) resultsByStudent.set(key, []);
    resultsByStudent.get(key).push(result);
  });

  const attendanceByStudent = new Map();
  attendance.forEach((record) => {
    record.records.forEach((entry) => {
      const key = String(entry.studentId);
      if (!studentIdSet.has(key)) return;
      const counts = attendanceByStudent.get(key) || { present: 0, absent: 0, late: 0, excused: 0, total: 0 };
      const status = String(entry.status || '').toLowerCase();
      if (Object.prototype.hasOwnProperty.call(counts, status)) counts[status] += 1;
      counts.total += 1;
      attendanceByStudent.set(key, counts);
    });
  });

  const scale = gradingScale?.ranges?.length ? gradingScale : defaultScale;
  const maxMark = Number(exam.maxMarks) > 0 ? Number(exam.maxMarks) : 100;
  const reports = students.map((student) => {
    const studentResults = (resultsByStudent.get(String(student._id)) || [])
      .sort((a, b) => String(a.subjectId?.name || '').localeCompare(String(b.subjectId?.name || '')));
    const scores = studentResults.map((result) => ({
      subjectId: result.subjectId?._id || result.subjectId,
      subject: result.subjectId?.name || 'Subject',
      code: result.subjectId?.code || '',
      marks: Number(result.marksObtained) || 0,
      maxMarks: maxMark,
      percentage: maxMark ? Math.round((Number(result.marksObtained) / maxMark) * 1000) / 10 : 0,
      grade: result.grade || '',
      points: Number(result.points) || 0,
    }));
    const totalMarks = scores.reduce((total, score) => total + score.marks, 0);
    const totalPossible = scores.length * maxMark;
    const percentage = totalPossible ? Math.round((totalMarks / totalPossible) * 1000) / 10 : 0;
    const overallGrade = gradeForPercentage(percentage, scale);
    const attendanceCounts = attendanceByStudent.get(String(student._id)) ||
      { present: 0, absent: 0, late: 0, excused: 0, total: 0 };

    return {
      student: {
        _id: student._id,
        name: student.name,
        studentId: student.studentId || '',
        email: student.email || '',
        photoUrl: student.photoUrl || student.avatar || '',
        dateOfBirth: student.dateOfBirth || null,
        gender: student.gender || '',
        guardianName: student.guardianName || '',
        hasGuardianEmail: Boolean(student.guardianEmail),
        classId: student.classId?._id || null,
        className: student.classId?.name || '',
        streamId: student.streamId?._id || null,
        streamName: student.streamId?.name || '',
      },
      _guardianEmail: student.guardianEmail || '',
      scores,
      metrics: {
        totalMarks,
        maxMarks: totalPossible,
        percentage,
        overallGrade: overallGrade.grade,
        points: overallGrade.points,
        classRank: null,
        streamRank: null,
        attendance: {
          ...attendanceCounts,
          rate: attendanceCounts.total
            ? Math.round(((attendanceCounts.present + attendanceCounts.late) / attendanceCounts.total) * 1000) / 10
            : 0,
        },
      },
    };
  });

  const assignRanks = (studentField, rankField) => {
    const groups = new Map();
    reports.filter((report) => report.scores.length).forEach((report) => {
      const key = String(report.student[studentField] || '');
      if (!key) return;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(report);
    });
    groups.forEach((group) => {
      group.sort((a, b) => b.metrics.percentage - a.metrics.percentage || a.student.name.localeCompare(b.student.name));
      group.forEach((report, index) => {
        report.metrics[rankField] = index + 1;
      });
    });
  };
  assignRanks('classId', 'classRank');
  assignRanks('streamId', 'streamRank');

  const compareGroups = (key) => {
    const groups = new Map();
    reports.forEach((report) => {
      const id = String(report.student[key === 'class' ? 'classId' : 'streamId'] || '');
      const name = report.student[key === 'class' ? 'className' : 'streamName'] || 'Unassigned';
      if (!id) return;
      const group = groups.get(id) || { id, name, total: 0, scored: 0, passCount: 0 };
      if (report.scores.length) {
        group.total += report.metrics.percentage;
        group.scored += 1;
        if (report.metrics.percentage >= 50) group.passCount += 1;
      }
      groups.set(id, group);
    });
    return [...groups.values()]
      .map((group) => ({
        id: group.id,
        name: group.name,
        students: group.scored,
        average: group.scored ? Math.round((group.total / group.scored) * 10) / 10 : 0,
        passRate: group.scored ? Math.round((group.passCount / group.scored) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.average - a.average);
  };
  const rankedStudents = [...reports]
    .filter((report) => report.scores.length)
    .sort((a, b) => b.metrics.percentage - a.metrics.percentage)
    .slice(0, 20)
    .map((report, index) => ({
      rank: index + 1,
      studentId: report.student._id,
      name: report.student.name,
      admissionNumber: report.student.studentId,
      className: report.student.className,
      streamName: report.student.streamName,
      average: report.metrics.percentage,
      grade: report.metrics.overallGrade,
    }));
  const scoredReports = reports.filter((report) => report.scores.length);

  return {
    exam: {
      _id: exam._id,
      title: exam.title,
      academicYear: exam.academicYear,
      term: exam.term,
      date: exam.date,
      maxMarks: maxMark,
      status: exam.status,
    },
    streams,
    reports,
    analytics: {
      totalStudents: reports.length,
      scoredStudents: scoredReports.length,
      average: scoredReports.length
        ? Math.round((scoredReports.reduce((total, report) => total + report.metrics.percentage, 0) / scoredReports.length) * 10) / 10
        : 0,
      passRate: scoredReports.length
        ? Math.round((scoredReports.filter((report) => report.metrics.percentage >= 50).length / scoredReports.length) * 1000) / 10
        : 0,
      classComparisons: compareGroups('class'),
      streamComparisons: compareGroups('stream'),
      topStudents: rankedStudents,
    },
  };
};

const reportDocumentSnapshot = ({ school, exam, report, template }) => ({
  title: template?.config?.reportTitle || 'Academic report',
  school: {
    name: school.name || '',
    code: school.code || '',
    address: school.address || '',
    phone: school.phone || '',
    logo: school.logo || '',
  },
  exam: {
    title: exam.title,
    academicYear: exam.academicYear,
    term: exam.term,
    date: exam.date ? new Date(exam.date).toISOString() : null,
  },
  report: {
    student: {
      name: report.student.name,
      studentId: report.student.studentId,
      dateOfBirth: report.student.dateOfBirth
        ? new Date(report.student.dateOfBirth).toISOString()
        : null,
      gender: report.student.gender,
      guardianName: report.student.guardianName,
      className: report.student.className,
      streamName: report.student.streamName,
    },
    scores: (report.scores || []).map((score) => ({
      subjectId: String(score.subjectId || ''),
      subject: score.subject,
      code: score.code,
      marks: score.marks,
      maxMarks: score.maxMarks,
      percentage: score.percentage,
      grade: score.grade,
      points: score.points,
    })),
    metrics: report.metrics,
  },
  template,
});

const reportTemplateFor = (savedTemplate) => {
  const templates = savedTemplate?.reportCardTemplates || [];
  const activeTemplate = templates.find(
    (item) => item.id === savedTemplate?.activeReportCardTemplateId
  ) || templates[0];
  if (activeTemplate) return activeTemplate;

  return {
    id: 'default-report-card',
    name: 'Classic report card',
    config: {
      reportTitle: savedTemplate?.header?.documentTitle || 'REPORT CARD',
      address: savedTemplate?.header?.addressLine || '',
      phone: savedTemplate?.header?.phone || '',
      email: savedTemplate?.header?.email || '',
      motto: savedTemplate?.header?.motto || '',
      primaryColor: savedTemplate?.branding?.bandColour || '#182235',
      accentColor: savedTemplate?.branding?.accentColour || '#c4a64f',
      logoUrl: savedTemplate?.branding?.logoUrl || '',
      showStudentPhoto: savedTemplate?.branding?.showStudentPhoto !== false,
      showAttendance: true,
      showMetrics: true,
      showSignatures: true,
      classTeacherName: savedTemplate?.remarks?.classTeacherName || '',
      principalName: savedTemplate?.remarks?.principalName || '',
      classTeacherRemark: savedTemplate?.remarks?.classTeacherRemark || '',
      principalRemark: savedTemplate?.remarks?.principalRemark || '',
    },
    sections: [
      {
        id: 'student-information',
        title: 'STUDENT INFORMATION',
        kind: 'fields',
        cells: [
          { fields: [
            { key: 'studentName', label: 'Student name' },
            { key: 'admissionNumber', label: 'Admission number' },
            { key: 'gender', label: 'Gender' },
          ] },
          { fields: [
            { key: 'className', label: 'Class' },
            { key: 'streamName', label: 'Stream' },
            { key: 'session', label: 'Session' },
          ] },
        ],
      },
      {
        id: 'subject-results',
        title: 'STATEMENT OF MARKS',
        kind: 'scores',
        columns: [
          { key: 'subject', label: 'Subject', visible: true },
          { key: 'marks', label: 'Marks', visible: true },
          { key: 'maxMarks', label: 'Max', visible: true },
          { key: 'percentage', label: '%', visible: true },
          { key: 'grade', label: 'Grade', visible: true },
        ],
      },
      {
        id: 'performance-summary',
        title: 'PERFORMANCE SUMMARY',
        kind: 'metrics',
        cells: [
          { fields: [
            { key: 'totalMarks', label: 'Total marks' },
            { key: 'percentage', label: 'Percentage' },
            { key: 'overallGrade', label: 'Overall grade' },
          ] },
          { fields: [
            { key: 'classRank', label: 'Class rank' },
            { key: 'streamRank', label: 'Stream rank' },
          ] },
        ],
      },
    ],
  };
};

exports.getOptions = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const [school, classes, streams, exams, students] = await Promise.all([
      School.findById(schoolId).select('name code address phone logo').lean(),
      ClassModel.find({ schoolId }).select('name').sort({ name: 1 }).lean(),
      ClassStream.find({ schoolId }).populate('classId', 'name').sort({ name: 1 }).lean(),
      Exam.find({ schoolId }).select('title academicYear term date maxMarks classStreams').sort({ date: -1 }).lean(),
      Staff.find({ schoolId, role: 'student' })
        .select('name studentId photoUrl avatar classId streamId gender dateOfBirth guardianPhone')
        .populate('classId', 'name')
        .populate('streamId', 'name')
        .sort({ name: 1 })
        .lean(),
    ]);

    res.status(200).json({
      school,
      classes,
      streams,
      exams,
      students: students.map((student) => ({
        _id: student._id,
        name: student.name,
        studentId: student.studentId || '',
        photoUrl: student.photoUrl || student.avatar || '',
        classId: student.classId?._id || null,
        className: student.classId?.name || '',
        streamId: student.streamId?._id || null,
        streamName: student.streamId?.name || '',
        gender: student.gender || '',
        dateOfBirth: student.dateOfBirth || null,
        guardianPhone: student.guardianPhone || '',
      })),
    });
  } catch (error) {
    console.error('[SCHOOL REPORT OPTIONS ERROR]', error);
    res.status(error.statusCode || 500).json({ message: error.message || 'Failed to load report options.' });
  }
};

exports.getIdCardStudents = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { classId, streamId } = req.query;
    if (!classId) {
      return res.status(400).json({ message: 'A class is required to generate student ID cards.' });
    }

    ensureObjectId(classId, 'Class ID');
    if (streamId) ensureObjectId(streamId, 'Stream ID');

    const classRecord = await ClassModel.findOne({ _id: classId, schoolId })
      .select('_id name')
      .lean();
    if (!classRecord) return res.status(404).json({ message: 'Class not found.' });

    let streamRecord = null;
    if (streamId) {
      streamRecord = await ClassStream.findOne({ _id: streamId, classId, schoolId })
        .select('_id name')
        .lean();
      if (!streamRecord) {
        return res.status(404).json({ message: 'Stream not found for the selected class.' });
      }
    }

    const query = { schoolId, role: 'student', classId };
    if (streamRecord) query.streamId = streamRecord._id;
    const students = await Staff.find(query)
      .select('name studentId photoUrl avatar gender dateOfBirth guardianPhone classId streamId')
      .populate('streamId', 'name')
      .sort({ name: 1, studentId: 1 })
      .lean();

    res.status(200).json({
      class: { _id: classRecord._id, name: classRecord.name },
      stream: streamRecord ? { _id: streamRecord._id, name: streamRecord.name } : null,
      total: students.length,
      students: students.map((student) => ({
        _id: student._id,
        name: student.name,
        studentId: student.studentId || '',
        photoUrl: student.photoUrl || student.avatar || '',
        classId: classRecord._id,
        className: classRecord.name,
        streamId: student.streamId?._id || student.streamId || null,
        streamName: student.streamId?.name || '',
        gender: student.gender || '',
        dateOfBirth: student.dateOfBirth || null,
        guardianPhone: student.guardianPhone || '',
      })),
    });
  } catch (error) {
    console.error('[ID CARD STUDENT LIST ERROR]', error);
    res.status(error.statusCode || 500).json({ message: error.message || 'Failed to load ID card students.' });
  }
};

const normalizeIdCardTemplate = (template) => {
  if (!template) return null;
  const config = {};
  for (const [key, value] of Object.entries(template.config || {})) {
    if (['string', 'number', 'boolean'].includes(typeof value)) config[key] = value;
  }
  return {
    id: String(template.id || ''),
    name: String(template.name || 'Student Identity Card'),
    config,
    fields: (Array.isArray(template.fields) ? template.fields : []).map((field) => ({
      key: String(field.key || ''),
      label: String(field.label || ''),
      x: Number(field.x) || 0,
      y: Number(field.y) || 0,
      width: Number(field.width) || 0,
    })),
  };
};

exports.issueStudentIdCardVerifications = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const requestedIds = req.body?.studentIds;
    if (
      !Array.isArray(requestedIds)
      || requestedIds.length < 1
      || requestedIds.length > 1000
      || requestedIds.some((id) => !mongoose.isValidObjectId(id))
    ) {
      return res.status(400).json({ message: 'Select between 1 and 1,000 valid students.' });
    }
    const studentIds = [...new Set(requestedIds.map(String))];
    const [students, school, savedTemplate] = await Promise.all([
      Staff.find({
        _id: { $in: studentIds },
        schoolId,
        role: 'student',
      })
        .select('name studentId photoUrl avatar gender dateOfBirth guardianPhone classId streamId')
        .populate('classId', 'name')
        .populate('streamId', 'name')
        .lean(),
      School.findById(schoolId).select('name code address phone logo').lean(),
      ReportTemplate.findOne({ schoolId }).lean(),
    ]);
    if (students.length !== studentIds.length) {
      return res.status(404).json({ message: 'One or more selected students were not found in this school.' });
    }
    if (!school) return res.status(404).json({ message: 'School not found.' });
    const activeTemplate = savedTemplate?.idCardTemplates?.find(
      (item) => item.id === savedTemplate.activeIdCardTemplateId
    ) || savedTemplate?.idCardTemplates?.[0] || null;
    const template = normalizeIdCardTemplate(activeTemplate);

    const issued = [];
    const failed = [];
    for (const student of students) {
      const studentSnapshot = {
        _id: String(student._id),
        name: student.name || '',
        studentId: student.studentId || '',
        photoUrl: student.photoUrl || student.avatar || '',
        gender: student.gender || '',
        dateOfBirth: student.dateOfBirth ? new Date(student.dateOfBirth).toISOString() : null,
        guardianPhone: student.guardianPhone || '',
        className: student.classId?.name || '',
        streamName: student.streamId?.name || '',
      };
      try {
        const document = await issueVerifiedDocument({
          schoolId,
          issuerId: req.user._id,
          documentType: 'id_card',
          snapshot: {
            title: `${template?.name || 'Student identity card'} — ${studentSnapshot.name}`,
            school: {
              name: school.name || '',
              code: school.code || '',
              address: school.address || '',
              phone: school.phone || '',
              logo: school.logo || '',
            },
            template,
            student: studentSnapshot,
          },
        });
        issued.push({
          studentId: String(student._id),
          verificationCode: document.verificationCode,
          verificationUrl: document.verificationUrl,
          issuedAt: document.document.issuedAt,
        });
      } catch (error) {
        failed.push({
          studentId: String(student._id),
          message: error.message || 'Unable to issue this ID card.',
        });
      }
    }

    if (!issued.length) {
      return res.status(503).json({
        message: failed[0]?.message || 'No ID card verification documents could be issued.',
        failed,
      });
    }
    return res.status(failed.length ? 207 : 201).json({
      issued,
      failed,
      message: `Issued verification for ${issued.length} of ${students.length} student ID cards.`,
    });
  } catch (error) {
    console.error('[ID CARD VERIFICATION ISSUE ERROR]', error);
    res.status(error.statusCode || 500).json({ message: error.message || 'Failed to issue ID card verifications.' });
  }
};

exports.getOverview = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { examId, classId, streamId } = req.query;
    if (!examId) return res.status(400).json({ message: 'Select an exam to load reports.' });
    const data = await buildExamReportData(schoolId, examId, { classId, streamId });
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(100, Math.max(10, Number.parseInt(req.query.pageSize, 10) || 50));
    const publicReports = data.reports
      .slice((page - 1) * pageSize, page * pageSize)
      .map(({ _guardianEmail, ...report }) => report);
    res.status(200).json({
      exam: data.exam,
      streams: data.streams.map(({ _id, name, classId }) => ({
        _id,
        name,
        classId: classId?._id || classId,
        className: classId?.name || '',
      })),
      analytics: data.analytics,
      students: publicReports,
      pagination: { page, pageSize, total: data.reports.length, pages: Math.ceil(data.reports.length / pageSize) },
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[SCHOOL REPORT OVERVIEW ERROR]', error);
    res.status(error.statusCode || 500).json({ message: error.message || 'Failed to load reports.' });
  }
};

exports.issueStudentReportVerification = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { studentId } = req.params;
    const { examId, classId, streamId } = req.body || {};
    ensureObjectId(studentId, 'Student ID');
    ensureObjectId(examId, 'Exam ID');
    const data = await buildExamReportData(schoolId, examId, { classId, streamId });
    const report = data.reports.find((item) => String(item.student._id) === String(studentId));
    if (!report) return res.status(404).json({ message: 'Student report not found for this exam.' });
    const [school, savedTemplate] = await Promise.all([
      School.findById(schoolId).select('name code address phone logo').lean(),
      ReportTemplate.findOne({ schoolId }).lean(),
    ]);
    if (!school) return res.status(404).json({ message: 'School not found.' });
    const template = reportTemplateFor(savedTemplate);
    const issued = await issueVerifiedDocument({
      schoolId,
      issuerId: req.user._id,
      documentType: 'report_card',
      snapshot: reportDocumentSnapshot({ school, exam: data.exam, report, template }),
    });
    return res.status(201).json({
      id: issued.document._id,
      verificationCode: issued.verificationCode,
      verificationUrl: issued.verificationUrl,
      issuedAt: issued.document.issuedAt,
    });
  } catch (error) {
    console.error('[REPORT VERIFICATION ISSUE ERROR]', error.message);
    return res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : 'Unable to issue report verification.',
    });
  }
};

exports.emailStudentReport = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { examId } = req.body || {};
    const { studentId } = req.params;
    ensureObjectId(studentId, 'Student ID');
    if (!examId) return res.status(400).json({ message: 'Exam ID is required.' });
    const data = await buildExamReportData(schoolId, examId);
    const report = data.reports.find((item) => String(item.student._id) === String(studentId));
    if (!report) return res.status(404).json({ message: 'Student is not included in this exam.' });
    if (!report._guardianEmail) {
      return res.status(400).json({ message: 'This student does not have a parent or guardian email on file.' });
    }

    const [school, savedTemplate] = await Promise.all([
      School.findById(schoolId).select('name code address phone logo').lean(),
      ReportTemplate.findOne({ schoolId }).lean(),
    ]);
    if (!school) return res.status(404).json({ message: 'School not found.' });
    const template = reportTemplateFor(savedTemplate);
    const issued = await issueVerifiedDocument({
      schoolId,
      issuerId: req.user._id,
      documentType: 'report_card',
      snapshot: reportDocumentSnapshot({ school, exam: data.exam, report, template }),
    });
    const pdfBuffer = await createReportCardPdf({
      report,
      exam: data.exam,
      school,
      template,
      verification: {
        verificationCode: issued.verificationCode,
        verificationUrl: issued.verificationUrl,
        issuedAt: issued.document.issuedAt,
      },
    });

    await sendReportEmail(report._guardianEmail, {
      schoolName: school.name || 'SomeshaKakuma',
      studentName: report.student.name,
      admissionNumber: report.student.studentId,
      className: report.student.className,
      streamName: report.student.streamName,
      examTitle: data.exam.title,
      academicYear: data.exam.academicYear,
      term: data.exam.term,
      scores: report.scores,
      metrics: report.metrics,
      verificationCode: issued.verificationCode,
      verificationUrl: issued.verificationUrl,
      issuedAt: issued.document.issuedAt,
      pdfBuffer,
    });
    res.status(200).json({
      message: `Verified PDF report emailed to the guardian for ${report.student.name}.`,
      verificationCode: issued.verificationCode,
    });
  } catch (error) {
    console.error('[EMAIL STUDENT REPORT ERROR]', error);
    res.status(error.statusCode || 500).json({ message: error.message || 'Failed to email the report.' });
  }
};
