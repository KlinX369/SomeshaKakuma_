const Exam = require('../models/Exam');
const Result = require('../models/Result');
const Attendance = require('../models/Attendance');
const GradingScale = require('../models/GradingScale');
const Staff = require('../models/Schema');
const Material = require('../models/Material');
const ClassStream = require('../models/ClassStream');
const ClassSubject = require('../models/ClassSubject');
const Subject = require('../models/Subject');
const Enrollment = require('../models/Enrollment');
const Topic = require('../models/Topic');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');   // FIX: was Submission
const { notify } = require('./notificationController');   // NEW
const { questionConfigurationError } = require('../services/assignmentQuestions');

const getSchoolId = (req) => req.user.schoolId;

const getInstructorAssignmentSummary = async (schoolId, instructorId, classSubjectIds) => {
  if (!classSubjectIds.length) {
    return { topics: [], assignments: [], pendingByAssignment: new Map() };
  }

  const topics = await Topic.find({
    schoolId,
    instructorId,
    classSubjectId: { $in: classSubjectIds },
  }).select('_id classSubjectId').lean();
  if (!topics.length) {
    return { topics, assignments: [], pendingByAssignment: new Map() };
  }

  const assignments = await Assignment.find({
    schoolId,
    instructorId,
    topicId: { $in: topics.map((topic) => topic._id) },
  }).select('_id topicId title maxScore isPublished dueDate').lean();
  if (!assignments.length) {
    return { topics, assignments, pendingByAssignment: new Map() };
  }

  const pendingRows = await AssignmentSubmission.aggregate([
    {
      $match: {
        schoolId,
        assignmentId: { $in: assignments.map((assignment) => assignment._id) },
        status: 'submitted',
      },
    },
    { $group: { _id: '$assignmentId', count: { $sum: 1 } } },
  ]);

  return {
    topics,
    assignments,
    pendingByAssignment: new Map(pendingRows.map((row) => [String(row._id), row.count])),
  };
};

const calculateGrade = (marks, scale) => {
  if (!scale || !scale.ranges) return { grade: 'N/A', points: 0 };
  for (const range of scale.ranges) {
    if (marks >= range.min && marks <= range.max) {
      return { grade: range.grade, points: range.points };
    }
  }
  return { grade: 'F', points: 0 };
};

const dayStart = (dateStr) => {
  const d = dateStr ? new Date(dateStr) : new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};
const dayEnd = (dateStr) => {
  const d = dayStart(dateStr);
  d.setHours(23, 59, 59, 999);
  return d;
};

// Resolve students for one class subject without leaking enrollments across streams.
const resolveStudentsForClassSubject = async (schoolId, classSubjectOrId) => {
  const cs = classSubjectOrId && classSubjectOrId.subjectId
    ? classSubjectOrId
    : await ClassSubject.findOne({ _id: classSubjectOrId, schoolId })
      .select('_id subjectId classStreamId isMandatory').lean();
  if (!cs) return [];

  const enrollments = await Enrollment.find({
    schoolId,
    streamId: cs.classStreamId,
    $or: [
      { enrolledClassSubjectIds: cs._id },
      { enrolledSubjectIds: cs.subjectId },
    ],
  }).distinct('studentId');

  const subject = await Subject.findOne({ _id: cs.subjectId, schoolId })
    .select('isCompulsory').lean();
  const isCompulsory = Boolean(subject?.isCompulsory || cs.isMandatory);
  if (!isCompulsory) return enrollments;

  return Staff.find({
    schoolId,
    streamId: cs.classStreamId,
    role: 'student',
  }).distinct('_id');
};

const resolveAttendanceStudentsForClassSubject = async (schoolId, classSubject) => {
  const enrolledStudentIds = await resolveStudentsForClassSubject(schoolId, classSubject);
  if (enrolledStudentIds.length) return enrolledStudentIds;

  return Staff.find({
    schoolId,
    streamId: classSubject.classStreamId,
    role: 'student',
  }).distinct('_id');
};

// =========================================================
// 1. DASHBOARD — instructor's exams, class-teacher assignment, teachings
// =========================================================
exports.getMyDashboard = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;

    const instructor = await Staff.findById(instructorId)
      .populate('classTeacherClassId', 'name')
      .populate('classTeacherStreamId', 'name')
      .lean();

    if (!instructor) return res.status(404).json({ message: 'Instructor not found.' });

    const exams = await Exam.find({ schoolId, type: { $in: ['Class', 'Master'] } })
      .sort({ date: -1 })
      .lean();

    const classTeacherAssignment = (instructor.isClassTeacher && instructor.classTeacherStreamId && instructor.classTeacherClassId) ? {
      classId: instructor.classTeacherClassId._id,
      className: instructor.classTeacherClassId.name,
      streamId: instructor.classTeacherStreamId._id,
      streamName: instructor.classTeacherStreamId.name,
      label: `${instructor.classTeacherClassId.name} ${instructor.classTeacherStreamId.name}`,
    } : null;

    const teachingAssignments = await ClassSubject.find({ schoolId, instructorId })
      .populate({ path: 'classStreamId', populate: { path: 'classId', select: 'name' } })
      .populate('subjectId', 'name code isCompulsory')
      .lean();

    const teachings = teachingAssignments
      .filter((t) => t.classStreamId && t.subjectId)
      .map((t) => ({
        classSubjectId: t._id,
        streamId: t.classStreamId._id,
        streamName: t.classStreamId.name,
        classId: t.classStreamId.classId?._id,
        className: t.classStreamId.classId?.name,
        subjectId: t.subjectId._id,
        subjectName: t.subjectId.name,
        subjectCode: t.subjectId.code,
        isMandatory: Boolean(t.isMandatory || t.subjectId.isCompulsory),
        label: `${t.subjectId.name} — ${t.classStreamId.classId?.name || ''} ${t.classStreamId.name || ''}`.trim(),
      }));

    const classStreamsById = new Map();
    teachingAssignments.forEach((teaching) => {
      if (teaching.classStreamId?._id) {
        classStreamsById.set(String(teaching.classStreamId._id), teaching.classStreamId._id);
      }
    });
    if (instructor.isClassTeacher && instructor.classTeacherStreamId?._id) {
      classStreamsById.set(String(instructor.classTeacherStreamId._id), instructor.classTeacherStreamId._id);
    }

    const [totalStudents, assignmentSummary] = await Promise.all([
      classStreamsById.size
        ? Staff.countDocuments({
            schoolId,
            streamId: { $in: [...classStreamsById.values()] },
            role: 'student',
          })
        : 0,
      getInstructorAssignmentSummary(
        schoolId,
        instructorId,
        teachingAssignments.map((teaching) => teaching._id)
      ),
    ]);

    const pendingGradings = [...assignmentSummary.pendingByAssignment.values()]
      .reduce((total, count) => total + count, 0);

    res.status(200).json({
      exams,
      isClassTeacher: Boolean(instructor.isClassTeacher),
      classTeacherAssignment,
      teachings,
      metrics: {
        activeClasses: classStreamsById.size,
        totalStudents,
        pendingGradings,
        subjectsTaught: teachings.length,
      },
    });
  } catch (error) {
    console.error('[INSTRUCTOR DASHBOARD ERROR]', error.message);
    res.status(500).json({ message: 'Failed to load dashboard.' });
  }
};

exports.getMyClasses = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;
    if (!schoolId) return res.status(400).json({ message: 'No school assigned to this instructor.' });

    const [instructor, teachingAssignments] = await Promise.all([
      Staff.findById(instructorId)
        .select('isClassTeacher classTeacherStreamId')
        .lean(),
      ClassSubject.find({ schoolId, instructorId })
        .populate({ path: 'classStreamId', populate: { path: 'classId', select: 'name' } })
        .populate('subjectId', 'name code isCompulsory')
        .lean(),
    ]);
    if (!instructor) return res.status(404).json({ message: 'Instructor not found.' });

    const streamIdsByKey = new Map();
    teachingAssignments.forEach((teaching) => {
      if (teaching.classStreamId?._id) {
        streamIdsByKey.set(String(teaching.classStreamId._id), teaching.classStreamId._id);
      }
    });
    if (instructor.isClassTeacher && instructor.classTeacherStreamId) {
      streamIdsByKey.set(String(instructor.classTeacherStreamId), instructor.classTeacherStreamId);
    }

    const streamIds = [...streamIdsByKey.values()];
    const streams = streamIds.length
      ? await ClassStream.find({ _id: { $in: streamIds }, schoolId })
          .populate('classId', 'name')
          .lean()
      : [];
    const classesByStream = new Map(streams.map((stream) => [String(stream._id), {
      classId: stream.classId?._id || null,
      className: stream.classId?.name || 'Class',
      streamId: stream._id,
      streamName: stream.name,
      isClassTeacher: Boolean(
        instructor.isClassTeacher &&
        String(instructor.classTeacherStreamId) === String(stream._id)
      ),
      studentCount: 0,
      students: [],
      subjects: [],
    }]));

    const classSubjectIds = teachingAssignments
      .filter((teaching) => classesByStream.has(String(teaching.classStreamId?._id)))
      .map((teaching) => teaching._id);
    const assignmentSummary = await getInstructorAssignmentSummary(
      schoolId,
      instructorId,
      classSubjectIds
    );
    const classSubjectByTopic = new Map(
      assignmentSummary.topics.map((topic) => [String(topic._id), String(topic.classSubjectId)])
    );
    const subjectAssessmentCounts = new Map();
    assignmentSummary.assignments.forEach((assignment) => {
      const classSubjectId = classSubjectByTopic.get(String(assignment.topicId));
      if (!classSubjectId) return;
      const current = subjectAssessmentCounts.get(classSubjectId) || { assignments: 0, pendingGradings: 0 };
      current.assignments += 1;
      current.pendingGradings += assignmentSummary.pendingByAssignment.get(String(assignment._id)) || 0;
      subjectAssessmentCounts.set(classSubjectId, current);
    });

    teachingAssignments.forEach((teaching) => {
      const stream = classesByStream.get(String(teaching.classStreamId?._id));
      if (!stream || !teaching.subjectId) return;
      const counts = subjectAssessmentCounts.get(String(teaching._id)) || { assignments: 0, pendingGradings: 0 };
      stream.subjects.push({
        classSubjectId: teaching._id,
        subjectId: teaching.subjectId._id,
        subjectName: teaching.subjectId.name,
        subjectCode: teaching.subjectId.code || '',
        isMandatory: Boolean(teaching.isMandatory || teaching.subjectId.isCompulsory),
        assignmentsCount: counts.assignments,
        pendingGradings: counts.pendingGradings,
      });
    });

    const students = streamIds.length
      ? await Staff.find({
          schoolId,
          streamId: { $in: streamIds },
          role: 'student',
        })
          .select('name email studentId photoUrl avatar streamId')
          .sort({ name: 1 })
          .lean()
      : [];
    students.forEach((student) => {
      const stream = classesByStream.get(String(student.streamId));
      if (stream) stream.students.push(student);
    });

    const classes = [...classesByStream.values()]
      .map((stream) => ({
        ...stream,
        studentCount: stream.students.length,
        subjects: stream.subjects.sort((a, b) => a.subjectName.localeCompare(b.subjectName)),
      }))
      .sort((a, b) => `${a.className} ${a.streamName}`.localeCompare(`${b.className} ${b.streamName}`));

    return res.status(200).json({ classes });
  } catch (error) {
    console.error('[GET INSTRUCTOR CLASSES ERROR]', error);
    return res.status(500).json({ message: 'Failed to load instructor classes.' });
  }
};

exports.updateMyProfilePhoto = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const photoUrl = String(req.body?.photoUrl || '').trim();
    if (!schoolId || !photoUrl) {
      return res.status(400).json({ message: 'A profile photo URL and school are required.' });
    }

    let uploadedPhoto;
    try {
      uploadedPhoto = new URL(photoUrl);
    } catch {
      return res.status(400).json({ message: 'A valid uploaded profile photo URL is required.' });
    }
    const requestOrigin = `${req.protocol}://${req.get('host')}`;
    const requiredPathPrefix = `/uploads/profile-pic/${schoolId}/`;
    if (
      uploadedPhoto.origin !== new URL(requestOrigin).origin ||
      !uploadedPhoto.pathname.startsWith(requiredPathPrefix)
    ) {
      return res.status(400).json({ message: 'The profile photo must be uploaded to this school account.' });
    }

    const instructor = await Staff.findOne({ _id: req.user._id, schoolId });
    if (!instructor) return res.status(404).json({ message: 'Instructor not found.' });

    instructor.photoUrl = photoUrl;
    instructor.avatar = photoUrl;
    await instructor.save();

    return res.status(200).json({
      message: 'Profile photo updated.',
      photoUrl: instructor.photoUrl,
      avatar: instructor.avatar,
    });
  } catch (error) {
    console.error('[UPDATE INSTRUCTOR PROFILE PHOTO ERROR]', error);
    return res.status(500).json({ message: 'Failed to update profile photo.' });
  }
};

// =========================================================
// 2. GRADING
// =========================================================
exports.submitMarks = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;
    const { examId, subjectId, classStreamId, results } = req.body;

    if (!Array.isArray(results) || results.length === 0) {
      return res.status(400).json({ message: 'At least one student mark is required.' });
    }
    if (!examId || !subjectId || !classStreamId) {
      return res.status(400).json({ message: 'Exam, subject, and class stream are required.' });
    }

    const exam = await Exam.findOne({ _id: examId, schoolId });
    if (!exam) return res.status(404).json({ message: 'Exam not found.' });
    if (exam.status === 'Published') return res.status(403).json({ message: 'Cannot edit marks for a published exam.' });

    const classSubject = await ClassSubject.findOne({
      schoolId, classStreamId, subjectId, instructorId
    });
    if (!classSubject) {
      return res.status(403).json({ message: 'You are not authorized to enter marks for this class and subject.' });
    }

    if (exam.classStreams?.length && !exam.classStreams.some((id) => String(id) === String(classStreamId))) {
      return res.status(403).json({ message: 'This exam is not assigned to the selected class stream.' });
    }

    const rosterIds = new Set(
      (await resolveStudentsForClassSubject(schoolId, classSubject)).map(String)
    );
    const submittedIds = new Set();
    for (const result of results) {
      const studentId = String(result?.studentId || '');
      const rawMarks = result?.marksObtained;
      if (rawMarks === null || rawMarks === undefined || rawMarks === '' || (typeof rawMarks === 'string' && !rawMarks.trim())) {
        return res.status(400).json({ message: 'Every submitted student must have a mark.' });
      }
      const marksObtained = Number(result?.marksObtained);
      if (!rosterIds.has(studentId)) {
        return res.status(400).json({ message: 'A submitted student is not in this class subject roster.' });
      }
      if (submittedIds.has(studentId)) {
        return res.status(400).json({ message: 'A student can only be submitted once per request.' });
      }
      if (!Number.isFinite(marksObtained) || marksObtained < 0 || marksObtained > exam.maxMarks) {
        return res.status(400).json({ message: `Marks must be between 0 and ${exam.maxMarks}.` });
      }
      submittedIds.add(studentId);
    }

    const scale = await GradingScale.findOne({ schoolId, isActive: true });
    const savedResults = [];
    const existingResults = await Result.find({
      schoolId,
      examId,
      subjectId,
      studentId: { $in: [...submittedIds] },
    });
    const resultByStudent = new Map(existingResults.map((result) => [String(result.studentId), result]));

    for (const r of results) {
      const existingResult = resultByStudent.get(String(r.studentId));
      if (
        existingResult &&
        existingResult.marksObtained !== Number(r.marksObtained) &&
        (typeof r.reason !== 'string' || !r.reason.trim())
      ) {
        return res.status(400).json({ message: 'A reason is required when editing an existing mark.' });
      }
    }

    for (const r of results) {
      const { studentId, marksObtained, reason } = r;
      const numericMarks = Number(marksObtained);
      const { grade, points } = calculateGrade(numericMarks, scale);

      const existingResult = resultByStudent.get(String(studentId));

      if (existingResult) {
        if (existingResult.marksObtained !== numericMarks) {
          existingResult.auditTrail.push({
            changedBy: instructorId,
            oldMarks: existingResult.marksObtained,
            newMarks: numericMarks,
            reason: reason.trim()
          });
          existingResult.marksObtained = numericMarks;
          existingResult.grade = grade;
          existingResult.points = points;
          await existingResult.save();
        }
        savedResults.push(existingResult);
      } else {
        const newResult = await Result.create({
          schoolId, examId, studentId, subjectId, classStreamId, instructorId,
          marksObtained: numericMarks, grade, points
        });
        savedResults.push(newResult);
      }
    }

    res.status(200).json({ message: 'Marks saved securely.', savedCount: savedResults.length });
  } catch (error) {
    console.error('[SUBMIT MARKS ERROR]', error);
    res.status(500).json({ message: 'Failed to save marks.' });
  }
};

exports.publishClassExam = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { examId } = req.params;
    const exam = await Exam.findOne({ _id: examId, schoolId });
    if (!exam) return res.status(404).json({ message: 'Exam not found.' });
    if (exam.type !== 'Class') return res.status(403).json({ message: 'Only Class exams can be published by instructors.' });
    exam.status = 'Published';
    await exam.save();
    res.status(200).json({ message: 'Class results published to students.' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to publish exam.' });
  }
};

// =========================================================
// 3. ATTENDANCE — save (class OR subject)
// =========================================================
exports.saveAttendance = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { type, streamId, subjectId, date, records } = req.body;

    if (!streamId || !Array.isArray(records)) {
      return res.status(400).json({ message: 'streamId and records are required.' });
    }
    if (!['class', 'subject'].includes(type)) {
      return res.status(400).json({ message: 'type must be "class" or "subject".' });
    }
    if (type === 'subject' && !subjectId) {
      return res.status(400).json({ message: 'subjectId is required for subject attendance.' });
    }

    const stream = await ClassStream.findOne({ _id: streamId, schoolId }).populate('classId', 'name');
    if (!stream) return res.status(404).json({ message: 'Stream not found.' });

    const dateStart = dayStart(date);
    if (Number.isNaN(dateStart.getTime())) return res.status(400).json({ message: 'A valid attendance date is required.' });

    let allowedStudentIds;
    if (type === 'class') {
      // Must be class teacher of this stream
      const isClassTeacher = await Staff.exists({
        _id: req.user._id, schoolId,
        isClassTeacher: true,
        classTeacherStreamId: stream._id,
      });
      if (!isClassTeacher) return res.status(403).json({ message: 'You are not the class teacher of this stream.' });
      allowedStudentIds = await Staff.find({ schoolId, streamId, role: 'student' }).distinct('_id');
    } else {
      // Must teach this subject in this stream
      const cs = await ClassSubject.findOne({
        schoolId, classStreamId: stream._id, subjectId, instructorId: req.user._id,
      });
      if (!cs) return res.status(403).json({ message: 'You do not teach this subject in this stream.' });
      allowedStudentIds = await resolveAttendanceStudentsForClassSubject(schoolId, cs);
    }

    const allowed = new Set(allowedStudentIds.map(String));
    const received = new Set();
    for (const record of records) {
      const studentId = String(record?.studentId || '');
      if (!allowed.has(studentId)) {
        return res.status(400).json({ message: 'Attendance contains a student outside the selected roster.' });
      }
      if (received.has(studentId)) {
        return res.status(400).json({ message: 'A student can only be marked once.' });
      }
      if (!['Present', 'Absent', 'Excused', 'Late'].includes(record?.status)) {
        return res.status(400).json({ message: 'Every student must have a valid attendance status.' });
      }
      received.add(studentId);
    }
    if (received.size !== allowed.size) {
      return res.status(400).json({ message: 'Attendance must include every student in the selected roster.' });
    }

    await Attendance.findOneAndUpdate(
      { schoolId, streamId, date: dateStart, subjectId: type === 'subject' ? subjectId : null },
      {
        schoolId,
        classId: `${stream.classId?.name || ''} ${stream.name || ''}`.trim(),
        streamId,
        subjectId: type === 'subject' ? subjectId : null,
        date: dateStart,
        instructorId: req.user._id,
        records,
      },
      { upsert: true, returnDocument: 'after' }
    );

    res.status(200).json({ message: 'Attendance saved.' });
  } catch (error) {
    console.error('[SAVE ATTENDANCE ERROR]', error.message);
    res.status(500).json({ message: 'Failed to save attendance.' });
  }
};

// =========================================================
// 4. ATTENDANCE OVERVIEW — summary counts (class + subject)
// =========================================================
exports.getAttendanceOverview = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;
    const dateStr = req.query.date;
    const d = dayStart(dateStr);

    const instructor = await Staff.findById(instructorId)
      .populate('classTeacherStreamId', 'name')
      .populate('classTeacherClassId', 'name')
      .lean();

    // ── Class summary (if class teacher) ──
    let classOverview = null;
    if (instructor.isClassTeacher && instructor.classTeacherStreamId) {
      const rec = await Attendance.findOne({
        schoolId, streamId: instructor.classTeacherStreamId._id, date: d, subjectId: null,
      }).lean();

      const records = rec?.records || [];
      classOverview = {
        streamId: instructor.classTeacherStreamId._id,
        className: instructor.classTeacherClassId?.name || '',
        streamName: instructor.classTeacherStreamId?.name || '',
        summary: {
          present: records.filter((r) => r.status === 'Present').length,
          absent: records.filter((r) => r.status === 'Absent').length,
          late: records.filter((r) => r.status === 'Late').length,
          excused: records.filter((r) => r.status === 'Excused').length,
          total: records.length,
        },
        marked: Boolean(rec),
      };
    }

    // ── Subject summary (aggregated across all subjects taught) ──
    const teachingCS = await ClassSubject.find({ schoolId, instructorId })
      .populate({ path: 'classStreamId', populate: { path: 'classId', select: 'name' } })
      .populate('subjectId', 'name')
      .lean();

    const subjectScopes = teachingCS
      .filter((cs) => cs.classStreamId && cs.subjectId)
      .map((cs) => ({
        streamId: cs.classStreamId._id,
        subjectId: cs.subjectId._id,
      }));
    const subjectRecords = subjectScopes.length
      ? await Attendance.find({
          schoolId,
          date: d,
          subjectId: { $ne: null },
          $or: subjectScopes,
        }).lean()
      : [];

    const recordBySubjectStream = new Map();
    subjectRecords.forEach((r) => {
      recordBySubjectStream.set(`${r.streamId}-${r.subjectId}`, r);
    });

    const bySubject = teachingCS.map((cs) => {
      if (!cs.classStreamId || !cs.subjectId) return null;
      const key = `${cs.classStreamId._id}-${cs.subjectId._id}`;
      const rec = recordBySubjectStream.get(key);
      const records = rec?.records || [];
      return {
        classSubjectId: cs._id,
        streamId: cs.classStreamId._id,
        streamName: cs.classStreamId.name,
        classId: cs.classStreamId.classId?._id,
        className: cs.classStreamId.classId?.name || '',
        subjectId: cs.subjectId._id,
        subjectName: cs.subjectId.name,
        summary: {
          present: records.filter((r) => r.status === 'Present').length,
          absent: records.filter((r) => r.status === 'Absent').length,
          late: records.filter((r) => r.status === 'Late').length,
          excused: records.filter((r) => r.status === 'Excused').length,
          total: records.length,
        },
        marked: Boolean(rec),
      };
    }).filter(Boolean);

    const subjectAggregate = bySubject.reduce((acc, s) => ({
      present: acc.present + s.summary.present,
      absent: acc.absent + s.summary.absent,
      late: acc.late + s.summary.late,
      excused: acc.excused + s.summary.excused,
      total: acc.total + s.summary.total,
    }), { present: 0, absent: 0, late: 0, excused: 0, total: 0 });

    res.status(200).json({
      date: d.toISOString().slice(0, 10),
      classOverview,
      subjectOverview: {
        summary: subjectAggregate,
        bySubject,
      },
    });
  } catch (error) {
    console.error('[ATTENDANCE OVERVIEW ERROR]', error.message);
    res.status(500).json({ message: 'Failed to load attendance overview.' });
  }
};

// =========================================================
// 5. ATTENDANCE ROSTER — drill-down student list
// =========================================================
exports.getAttendanceRoster = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;
    const { date: dateStr, type, status, streamId, subjectId } = req.query;

    if (!type || !['class', 'subject'].includes(type)) {
      return res.status(400).json({ message: 'type must be class or subject.' });
    }
    if (!status || !['Present', 'Absent', 'Late', 'Excused'].includes(status)) {
      return res.status(400).json({ message: 'Invalid status.' });
    }

    const d = dayStart(dateStr);
    const instructor = await Staff.findById(instructorId).lean();

    let recordsToScan = [];

    if (type === 'class') {
      if (!instructor.isClassTeacher || !instructor.classTeacherStreamId) {
        return res.status(403).json({ message: 'You are not a class teacher.' });
      }
      const rec = await Attendance.findOne({
        schoolId, streamId: instructor.classTeacherStreamId, date: d, subjectId: null,
      }).lean();
      if (rec) recordsToScan = [rec];
    } else {
      const currentTeachings = await ClassSubject.find({ schoolId, instructorId })
        .select('classStreamId subjectId').lean();
      const subjectScopes = currentTeachings
        .filter((teaching) =>
          (!streamId || String(teaching.classStreamId) === String(streamId)) &&
          (!subjectId || String(teaching.subjectId) === String(subjectId))
        )
        .map((teaching) => ({
          streamId: teaching.classStreamId,
          subjectId: teaching.subjectId,
        }));
      if (subjectScopes.length) {
        recordsToScan = await Attendance.find({
          schoolId, date: d, subjectId: { $ne: null }, $or: subjectScopes,
        }).lean();
      }
    }

    const studentIds = new Set();
    const entries = [];
    recordsToScan.forEach((rec) => {
      (rec.records || []).forEach((r) => {
        if (r.status === status) {
          studentIds.add(String(r.studentId));
          entries.push({
            studentId: String(r.studentId),
            subjectId: rec.subjectId,
            streamId: rec.streamId,
          });
        }
      });
    });

    const students = await Staff.find({ _id: { $in: [...studentIds] } })
      .select('name email studentId photoUrl avatar')
      .lean();

    const subjects = await Subject.find({ _id: { $in: entries.map((e) => e.subjectId).filter(Boolean) } }).select('name').lean();
    const subjectNameById = new Map(subjects.map((s) => [String(s._id), s.name]));

    const items = students.map((s) => {
      const entry = entries.find((e) => e.studentId === String(s._id));
      return {
        _id: s._id,
        name: s.name,
        email: s.email,
        admissionNumber: s.studentId,
        photoUrl: s.photoUrl,
        avatar: s.avatar,
        subjectName: entry?.subjectId ? subjectNameById.get(String(entry.subjectId)) : null,
      };
    });

    res.status(200).json({ students: items });
  } catch (error) {
    console.error('[ATTENDANCE ROSTER ERROR]', error.message);
    res.status(500).json({ message: 'Failed to load roster.' });
  }
};

// =========================================================
// 6. STUDENTS ROSTER (for marking attendance)
// =========================================================
exports.getRosterForMarking = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { streamId, subjectId, date } = req.query;
    if (!streamId) return res.status(400).json({ message: 'streamId required.' });

    const stream = await ClassStream.findOne({ _id: streamId, schoolId });
    if (!stream) return res.status(404).json({ message: 'Stream not found.' });

    if (subjectId) {
      const cs = await ClassSubject.findOne({
        schoolId, classStreamId: streamId, subjectId, instructorId: req.user._id,
      });
      if (!cs) return res.status(404).json({ message: 'ClassSubject not found.' });

      const studentIds = await resolveAttendanceStudentsForClassSubject(schoolId, cs);
      const students = await Staff.find({ _id: { $in: studentIds }, schoolId, streamId, role: 'student' })
        .select('name email studentId photoUrl avatar')
        .sort({ name: 1 })
        .lean();
      const dateStart = dayStart(date);
      if (Number.isNaN(dateStart.getTime())) return res.status(400).json({ message: 'A valid attendance date is required.' });
      const attendance = await Attendance.findOne({
        schoolId, streamId, date: dateStart, subjectId,
      }).select('records').lean();
      const rosterStudentIds = new Set(students.map((student) => String(student._id)));
      return res.status(200).json({
        students,
        attendance: Object.fromEntries((attendance?.records || [])
          .filter((record) => rosterStudentIds.has(String(record.studentId)))
          .map((record) => [String(record.studentId), record.status])),
      });
    }

    const isClassTeacher = await Staff.exists({
      _id: req.user._id, schoolId, isClassTeacher: true, classTeacherStreamId: streamId,
    });
    if (!isClassTeacher) return res.status(403).json({ message: 'You are not the class teacher of this stream.' });

    // Class roster — all students in this stream
    const students = await Staff.find({ schoolId, streamId, role: 'student' })
      .select('name email studentId photoUrl avatar')
      .sort({ name: 1 })
      .lean();

    const dateStart = dayStart(date);
    if (Number.isNaN(dateStart.getTime())) return res.status(400).json({ message: 'A valid attendance date is required.' });
    const attendance = await Attendance.findOne({
      schoolId, streamId, date: dateStart, subjectId: null,
    }).select('records').lean();
    const rosterStudentIds = new Set(students.map((student) => String(student._id)));

    res.status(200).json({
      students,
      attendance: Object.fromEntries((attendance?.records || [])
        .filter((record) => rosterStudentIds.has(String(record.studentId)))
        .map((record) => [String(record.studentId), record.status])),
    });
  } catch (error) {
    console.error('[GET ROSTER FOR MARKING ERROR]', error.message);
    res.status(500).json({ message: 'Failed to load roster.' });
  }
};

exports.getAssessmentRoster = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { classSubjectId, examId } = req.query;
    if (!isValidObjectId(classSubjectId) || !isValidObjectId(examId)) {
      return res.status(400).json({ message: 'Valid classSubjectId and examId are required.' });
    }

    const classSubject = await ClassSubject.findOne({
      _id: classSubjectId, schoolId, instructorId: req.user._id,
    }).lean();
    if (!classSubject) return res.status(403).json({ message: 'You are not assigned to this class subject.' });

    const exam = await Exam.findOne({ _id: examId, schoolId }).select('classStreams').lean();
    if (!exam) return res.status(404).json({ message: 'Exam not found.' });
    if (exam.classStreams?.length && !exam.classStreams.some((id) => String(id) === String(classSubject.classStreamId))) {
      return res.status(403).json({ message: 'This exam is not assigned to the selected class stream.' });
    }

    const studentIds = await resolveStudentsForClassSubject(schoolId, classSubject);
    const [students, results] = await Promise.all([
      Staff.find({
        _id: { $in: studentIds }, schoolId, streamId: classSubject.classStreamId, role: 'student',
      }).select('name email studentId photoUrl avatar').sort({ name: 1 }).lean(),
      Result.find({
        schoolId, examId, subjectId: classSubject.subjectId, classStreamId: classSubject.classStreamId,
      }).select('studentId marksObtained grade points').lean(),
    ]);

    const resultByStudent = new Map(results.map((result) => [String(result.studentId), result]));
    res.status(200).json({
      students: students.map((student) => {
        const result = resultByStudent.get(String(student._id));
        return {
          ...student,
          marksObtained: result?.marksObtained ?? null,
          grade: result?.grade ?? null,
        };
      }),
    });
  } catch (error) {
    console.error('[GET ASSESSMENT ROSTER ERROR]', error.message);
    res.status(500).json({ message: 'Failed to load assessment roster.' });
  }
};

// =========================================================
// 7. MATERIALS (existing)
// =========================================================
exports.createMaterial = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return res.status(400).json({ message: 'No school assigned to this user.' });
    const { title, fileUrl, fileName, subject, stream } = req.body;
    if (!title || !fileUrl || !fileName) {
      return res.status(400).json({ message: 'Missing required fields.' });
    }
    const material = new Material({
      schoolId,
      instructorId: req.user._id,
      title, fileUrl, fileName,
      subject: subject || 'General',
      stream: stream || 'All'
    });
    await material.save();
    res.status(201).json({ message: 'Material created successfully', material });
  } catch (error) {
    console.error('[CREATE MATERIAL ERROR]', error);
    res.status(500).json({ message: 'Failed to create material.' });
  }
};

exports.getMaterials = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    if (!schoolId) return res.status(400).json({ message: 'No school assigned.' });
    const materials = await Material.find({ schoolId }).sort({ createdAt: -1 });
    res.status(200).json(materials);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch materials.' });
  }
};



// =========================================================
// 8. TOPIC / MATERIAL / ASSIGNMENT MANAGEMENT
// =========================================================

const isValidObjectId = (id) => /^[a-f\d]{24}$/i.test(String(id || ''));

const getNextOrderIndex = async (Model, query) => {
  const lastItem = await Model.findOne(query)
    .sort({ orderIndex: -1 })
    .select('orderIndex')
    .lean();

  return (lastItem?.orderIndex ?? -1) + 1;
};

// Reorder records reliably, including older records whose orderIndex
// values may all still be zero.
const reorderOwnedRecords = async (Model, query, itemId, direction) => {
  if (!['up', 'down'].includes(direction)) {
    return { error: 'Direction must be up or down.' };
  }

  const items = await Model.find(query)
    .sort({ orderIndex: 1, createdAt: 1, _id: 1 })
    .select('_id orderIndex')
    .lean();

  const currentIndex = items.findIndex(
    (item) => String(item._id) === String(itemId)
  );

  if (currentIndex === -1) return { notFound: true };

  const targetIndex = direction === 'up'
    ? currentIndex - 1
    : currentIndex + 1;

  // Already at the beginning/end.
  if (targetIndex < 0 || targetIndex >= items.length) {
    return { success: true };
  }

  [items[currentIndex], items[targetIndex]] = [
    items[targetIndex],
    items[currentIndex],
  ];

  await Model.bulkWrite(
    items.map((item, index) => ({
      updateOne: {
        filter: { _id: item._id },
        update: { $set: { orderIndex: index } },
      },
    }))
  );

  return { success: true };
};

// ---------------------------------------------------------
// NEW: Sanitize assignment question payload.
// Guarantees structural safety regardless of what the client sends.
// ---------------------------------------------------------
const sanitizeQuestions = (input) => {
  if (!Array.isArray(input)) return [];
  const VALID_TYPES = ['short_answer', 'long_answer', 'single_choice', 'multiple_choice', 'fill_in_blank'];

  return input
    .map((q, idx) => {
      if (!q || typeof q !== 'object') return null;
      if (!VALID_TYPES.includes(q.type)) return null;
      const type = q.type;
      const text = String(q.text || '').trim().slice(0, 2000);
      if (!text) return null;

      const rawPoints = q.points;
      const points = rawPoints === '' || rawPoints === undefined || rawPoints === null ? 1 : Number(rawPoints);
      if (!Number.isFinite(points) || points < 0) return null;

      const options = ['single_choice', 'multiple_choice'].includes(type) && Array.isArray(q.options)
        ? q.options
            .map((o) => ({
              text: String(o?.text || '').trim().slice(0, 500),
              isCorrect: Boolean(o?.isCorrect),
            }))
            .filter((o) => o.text)
            .slice(0, 10)
        : [];

      const blankAnswers = type === 'fill_in_blank' && Array.isArray(q.blankAnswers)
        ? q.blankAnswers
            .map((a) => String(a || '').trim().slice(0, 500))
            .slice(0, 10)
        : [];

      return {
        type,
        text,
        points,
        options,
        blankAnswers,
        orderIndex: idx,
      };
    })
    .filter(Boolean)
    .slice(0, 50);
};

// ---------------------------------------------------------
// TOPICS: LIST
// GET /api/instructor/topics?classSubjectId=...
// ---------------------------------------------------------
exports.getTopics = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;
    const { classSubjectId } = req.query;

    if (!schoolId) {
      return res.status(400).json({
        message: 'No school assigned to this instructor.',
      });
    }

    if (!isValidObjectId(classSubjectId)) {
      return res.status(400).json({
        message: 'A valid classSubjectId is required.',
      });
    }

    // Confirm this subject is assigned to the current instructor.
    const classSubject = await ClassSubject.findOne({
      _id: classSubjectId,
      schoolId,
      instructorId,
    }).lean();

    if (!classSubject) {
      return res.status(403).json({
        message: 'You are not assigned to this class subject.',
      });
    }

    const topics = await Topic.find({
      schoolId,
      instructorId,
      classSubjectId,
    })
      .sort({ orderIndex: 1, createdAt: 1 })
      .lean();

    if (topics.length === 0) {
      return res.status(200).json({ topics: [] });
    }

    const topicIds = topics.map((topic) => topic._id);

    const [materials, assignments] = await Promise.all([
      Material.find({
        schoolId,
        instructorId,
        topicId: { $in: topicIds },
      })
        .sort({ orderIndex: 1, createdAt: 1 })
        .lean(),

      Assignment.find({
        schoolId,
        instructorId,
        topicId: { $in: topicIds },
      })
        .sort({ orderIndex: 1, createdAt: 1 })
        .lean(),
    ]);

    // Count ungraded submissions for each assignment.
    const assignmentIds = assignments.map((item) => item._id);

    const pendingSubmissions = assignmentIds.length
      ? await AssignmentSubmission.find({
          schoolId,
          assignmentId: { $in: assignmentIds },
          status: 'submitted',
        })
          .select('assignmentId')
          .lean()
      : [];

    const materialsByTopic = new Map();
    const assignmentsByTopic = new Map();
    const pendingByAssignment = new Map();

    materials.forEach((material) => {
      const key = String(material.topicId);

      if (!materialsByTopic.has(key)) {
        materialsByTopic.set(key, []);
      }

      materialsByTopic.get(key).push(material);
    });

    assignments.forEach((assignment) => {
      const key = String(assignment.topicId);

      if (!assignmentsByTopic.has(key)) {
        assignmentsByTopic.set(key, []);
      }

      const assignmentPendingCount =
        pendingByAssignment.get(String(assignment._id)) || 0;

      assignmentsByTopic.get(key).push({
        ...assignment,
        pendingSubmissions: assignmentPendingCount,
      });
    });

    pendingSubmissions.forEach((submission) => {
      const key = String(submission.assignmentId);
      pendingByAssignment.set(
        key,
        (pendingByAssignment.get(key) || 0) + 1
      );
    });

    // Rebuild assignment lists with their actual pending counts.
    const topicsWithContent = topics.map((topic) => {
      const topicKey = String(topic._id);

      const topicAssignments =
        assignmentsByTopic.get(topicKey) || [];

      const assignmentsWithPending = topicAssignments.map((assignment) => ({
        ...assignment,
        pendingSubmissions:
          pendingByAssignment.get(String(assignment._id)) || 0,
      }));

      return {
        ...topic,
        materials: materialsByTopic.get(topicKey) || [],
        assignments: assignmentsWithPending,
      };
    });

    return res.status(200).json({
      topics: topicsWithContent,
    });
  } catch (error) {
    console.error('[GET INSTRUCTOR TOPICS ERROR]', error);
    return res.status(500).json({
      message: 'Failed to load topics.',
    });
  }
};

// ---------------------------------------------------------
// TOPICS: CREATE
// POST /api/instructor/topics
// ---------------------------------------------------------
exports.createTopic = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;

    const { classSubjectId, title, description } = req.body;

    if (!schoolId) {
      return res.status(400).json({
        message: 'No school assigned to this instructor.',
      });
    }

    if (!isValidObjectId(classSubjectId)) {
      return res.status(400).json({
        message: 'A valid classSubjectId is required.',
      });
    }

    if (!title || !String(title).trim()) {
      return res.status(400).json({
        message: 'Topic title is required.',
      });
    }

    if (String(title).trim().length > 120) {
      return res.status(400).json({
        message: 'Topic title cannot exceed 120 characters.',
      });
    }

    const classSubject = await ClassSubject.findOne({
      _id: classSubjectId,
      schoolId,
      instructorId,
    });

    if (!classSubject) {
      return res.status(403).json({
        message: 'You are not assigned to this class subject.',
      });
    }

    const orderIndex = await getNextOrderIndex(Topic, {
      schoolId,
      instructorId,
      classSubjectId,
    });

    const topic = await Topic.create({
      schoolId,
      classSubjectId,
      instructorId,
      title: String(title).trim(),
      description: description || '',
      orderIndex,
    });

    return res.status(201).json({
      message: 'Topic created successfully.',
      topic: {
        ...topic.toObject(),
        materials: [],
        assignments: [],
      },
    });
  } catch (error) {
    console.error('[CREATE TOPIC ERROR]', error);
    return res.status(500).json({
      message: 'Failed to create topic.',
    });
  }
};

// ---------------------------------------------------------
// TOPICS: UPDATE
// PATCH /api/instructor/topics/:id
// ---------------------------------------------------------
exports.updateTopic = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid topic ID.' });
    }

    const update = {};

    if (req.body.title !== undefined) {
      const title = String(req.body.title).trim();

      if (!title) {
        return res.status(400).json({
          message: 'Topic title cannot be empty.',
        });
      }

      if (title.length > 120) {
        return res.status(400).json({
          message: 'Topic title cannot exceed 120 characters.',
        });
      }

      update.title = title;
    }

    if (req.body.description !== undefined) {
      update.description = req.body.description;
    }

    if (req.body.isPublished !== undefined) {
      if (typeof req.body.isPublished !== 'boolean') {
        return res.status(400).json({
          message: 'isPublished must be a boolean.',
        });
      }

      update.isPublished = req.body.isPublished;
    }

    if (Object.keys(update).length === 0) {
      return res.status(400).json({
        message: 'No valid topic fields were provided.',
      });
    }

    // NEW: capture pre-update state when a publish flip is possible.
    const mightPublish = update.isPublished === true;
    const before = mightPublish
      ? await Topic.findOne({ _id: id, schoolId, instructorId }).select('isPublished').lean()
      : null;

    const topic = await Topic.findOneAndUpdate(
      {
        _id: id,
        schoolId,
        instructorId,
      },
      { $set: update },
      { returnDocument: 'after', runValidators: true }
    );

    if (!topic) {
      return res.status(404).json({
        message: 'Topic not found.',
      });
    }

    // NEW: notify enrolled students on false → true publish flip.
    // ✨ FIX: use the shared resolver so compulsory subjects + subject-based
    // enrolment paths are honoured, not just legacy classSubject IDs.
    if (before && before.isPublished === false && topic.isPublished === true) {
      const studentIds = await resolveStudentsForClassSubject(schoolId, topic.classSubjectId);

      void notify({
        schoolId,
        recipientIds: studentIds,
        recipientRole: 'student',
        type: 'topic_published',
        title: `New topic: ${topic.title}`,
        message: `"${topic.title}" is now visible with materials and assignments.`,
        relatedId: topic._id,
        classSubjectId: topic.classSubjectId,
        link: 'content',
      });
    }

    return res.status(200).json({
      message: 'Topic updated successfully.',
      topic,
    });
  } catch (error) {
    console.error('[UPDATE TOPIC ERROR]', error);
    return res.status(500).json({
      message: 'Failed to update topic.',
    });
  }
};

// ---------------------------------------------------------
// TOPICS: DELETE
// DELETE /api/instructor/topics/:id
// Also deletes the topic's materials, assignments and submissions.
// ---------------------------------------------------------
exports.deleteTopic = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid topic ID.' });
    }

    const topic = await Topic.findOne({
      _id: id,
      schoolId,
      instructorId,
    });

    if (!topic) {
      return res.status(404).json({
        message: 'Topic not found.',
      });
    }

    const assignments = await Assignment.find({
      schoolId,
      topicId: topic._id,
      instructorId,
    })
      .select('_id')
      .lean();

    const assignmentIds = assignments.map((item) => item._id);

    await Promise.all([
      Material.deleteMany({
        schoolId,
        topicId: topic._id,
        instructorId,
      }),

      AssignmentSubmission.deleteMany({
        schoolId,
        assignmentId: { $in: assignmentIds },
      }),

      Assignment.deleteMany({
        schoolId,
        topicId: topic._id,
        instructorId,
      }),

      topic.deleteOne(),
    ]);

    return res.status(200).json({
      message: 'Topic and its content deleted successfully.',
    });
  } catch (error) {
    console.error('[DELETE TOPIC ERROR]', error);
    return res.status(500).json({
      message: 'Failed to delete topic.',
    });
  }
};

// ---------------------------------------------------------
// TOPICS: REORDER
// PATCH /api/instructor/topics/:id/reorder
// ---------------------------------------------------------
exports.reorderTopic = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;
    const { id } = req.params;
    const { direction } = req.body;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid topic ID.' });
    }

    const topic = await Topic.findOne({
      _id: id,
      schoolId,
      instructorId,
    }).select('classSubjectId');

    if (!topic) {
      return res.status(404).json({
        message: 'Topic not found.',
      });
    }

    const result = await reorderOwnedRecords(
      Topic,
      {
        schoolId,
        instructorId,
        classSubjectId: topic.classSubjectId,
      },
      id,
      direction
    );

    if (result.error) {
      return res.status(400).json({ message: result.error });
    }

    return res.status(200).json({
      message: 'Topic order updated.',
    });
  } catch (error) {
    console.error('[REORDER TOPIC ERROR]', error);
    return res.status(500).json({
      message: 'Failed to reorder topic.',
    });
  }
};

// =========================================================
// MATERIALS
// =========================================================

// ---------------------------------------------------------
// MATERIALS: CREATE
// POST /api/instructor/materials
// ---------------------------------------------------------
exports.createTopicMaterial = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;

    const {
      topicId,
      kind,
      title,
      description,
      fileUrl,
      externalUrl,
      fileName,
      fileSize,
      mimeType,
      thumbnailUrl,
    } = req.body;

    if (!isValidObjectId(topicId)) {
      return res.status(400).json({
        message: 'A valid topicId is required.',
      });
    }

    if (!title || !String(title).trim()) {
      return res.status(400).json({
        message: 'Material title is required.',
      });
    }

    if (!['video', 'image', 'document', 'link'].includes(kind)) {
      return res.status(400).json({
        message: 'Invalid material type.',
      });
    }

    if (kind === 'link' && !String(externalUrl || '').trim()) {
      return res.status(400).json({
        message: 'An external URL is required for link materials.',
      });
    }

    if (kind !== 'link' && (!fileUrl || !fileName)) {
      return res.status(400).json({
        message: 'Upload a file before saving this material.',
      });
    }

    const topic = await Topic.findOne({
      _id: topicId,
      schoolId,
      instructorId,
    });

    if (!topic) {
      return res.status(404).json({
        message: 'Topic not found or you do not have access to it.',
      });
    }

    const orderIndex = await getNextOrderIndex(Material, {
      schoolId,
      instructorId,
      topicId,
    });

    const material = await Material.create({
      schoolId,
      topicId,
      instructorId,
      kind,
      title: String(title).trim(),
      description: description || '',
      fileUrl: kind === 'link' ? '' : fileUrl,
      externalUrl: kind === 'link' ? externalUrl : '',
      fileName: kind === 'link' ? '' : fileName,
      fileSize: Number(fileSize) || 0,
      mimeType: mimeType || '',
      thumbnailUrl: thumbnailUrl || '',
      orderIndex,
    });

    // NEW: notify enrolled students.
    // ✨ FIX: use the shared resolver so compulsory subjects + subject-based
    // enrolment paths are honoured, not just legacy classSubject IDs.
    const studentIds = await resolveStudentsForClassSubject(schoolId, topic.classSubjectId);

    void notify({
      schoolId,
      recipientIds: studentIds,
      recipientRole: 'student',
      type: 'material_posted',
      title: `New material: ${material.title}`,
      message: `A new ${material.kind} was added in "${topic.title}".`,
      relatedId: material._id,
      classSubjectId: topic.classSubjectId,
      link: 'content',
    });

    return res.status(201).json({
      message: 'Material created successfully.',
      material,
    });
  } catch (error) {
    console.error('[CREATE TOPIC MATERIAL ERROR]', error);
    return res.status(500).json({
      message: 'Failed to create material.',
    });
  }
};

// ---------------------------------------------------------
// MATERIALS: LIST
// GET /api/instructor/materials
// Kept as an array response, matching the previous handler's contract.
// ---------------------------------------------------------
exports.getInstructorMaterials = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;

    const materials = await Material.find({
      schoolId,
      instructorId,
    })
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json(materials);
  } catch (error) {
    console.error('[GET INSTRUCTOR MATERIALS ERROR]', error);
    return res.status(500).json({
      message: 'Failed to fetch materials.',
    });
  }
};

// ---------------------------------------------------------
// MATERIALS: DELETE
// DELETE /api/instructor/materials/:id
// ---------------------------------------------------------
exports.deleteTopicMaterial = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid material ID.' });
    }

    const material = await Material.findOneAndDelete({
      _id: id,
      schoolId,
      instructorId,
    });

    if (!material) {
      return res.status(404).json({
        message: 'Material not found.',
      });
    }

    return res.status(200).json({
      message: 'Material deleted successfully.',
    });
  } catch (error) {
    console.error('[DELETE MATERIAL ERROR]', error);
    return res.status(500).json({
      message: 'Failed to delete material.',
    });
  }
};

// ---------------------------------------------------------
// MATERIALS: REORDER
// PATCH /api/instructor/materials/:id/reorder
// ---------------------------------------------------------
exports.reorderTopicMaterial = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;
    const { id } = req.params;
    const { direction } = req.body;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid material ID.' });
    }

    const material = await Material.findOne({
      _id: id,
      schoolId,
      instructorId,
    }).select('topicId');

    if (!material) {
      return res.status(404).json({
        message: 'Material not found.',
      });
    }

    const result = await reorderOwnedRecords(
      Material,
      {
        schoolId,
        instructorId,
        topicId: material.topicId,
      },
      id,
      direction
    );

    if (result.error) {
      return res.status(400).json({ message: result.error });
    }

    return res.status(200).json({
      message: 'Material order updated.',
    });
  } catch (error) {
    console.error('[REORDER MATERIAL ERROR]', error);
    return res.status(500).json({
      message: 'Failed to reorder material.',
    });
  }
};

// =========================================================
// ASSIGNMENTS
// =========================================================

// ---------------------------------------------------------
// ASSIGNMENTS: CREATE
// POST /api/instructor/assignments
// NOW supports optional `questions` array + auto maxScore.
// ---------------------------------------------------------
exports.createTopicAssignment = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;

    const {
      topicId,
      title,
      instructions,
      dueDate,
      maxScore,
      submissionType,
      isPublished,
      attachments,
      questions,
    } = req.body;

    if (!isValidObjectId(topicId)) {
      return res.status(400).json({
        message: 'A valid topicId is required.',
      });
    }

    if (!title || !String(title).trim()) {
      return res.status(400).json({
        message: 'Assignment title is required.',
      });
    }

    const validSubmissionTypes = ['file', 'text', 'either'];
    const selectedSubmissionType = submissionType || 'either';

    if (!validSubmissionTypes.includes(selectedSubmissionType)) {
      return res.status(400).json({
        message: 'Invalid submission type.',
      });
    }

    if (questions !== undefined && !Array.isArray(questions)) {
      return res.status(400).json({ message: 'Questions must be provided as a list.' });
    }

    // NEW: sanitize questions and use them to compute fallback max score.
    const sanitizedQuestions = sanitizeQuestions(questions);
    if (Array.isArray(questions) && sanitizedQuestions.length !== questions.length) {
      return res.status(400).json({
        message: 'Every question must have valid text, a supported type, and non-negative points.',
      });
    }
    const questionError = questionConfigurationError(sanitizedQuestions);
    if (questionError) return res.status(400).json({ message: questionError });
    const questionsTotal = sanitizedQuestions.reduce((sum, q) => sum + (q.points || 0), 0);

    const maxScoreOmitted = maxScore === undefined || maxScore === null || maxScore === '';
    const parsedMaxScore = maxScoreOmitted
      ? (sanitizedQuestions.length > 0 && questionsTotal > 0 ? questionsTotal : 100)
      : Number(maxScore);

    if (!Number.isFinite(parsedMaxScore) || parsedMaxScore < 0) {
      return res.status(400).json({
        message: 'Maximum score must be a valid number greater than or equal to zero.',
      });
    }
    if (sanitizedQuestions.length && parsedMaxScore < questionsTotal) {
      return res.status(400).json({
        message: 'Maximum score cannot be lower than the total points assigned to questions.',
      });
    }

    let parsedDueDate = null;

    if (dueDate) {
      parsedDueDate = new Date(dueDate);

      if (Number.isNaN(parsedDueDate.getTime())) {
        return res.status(400).json({
          message: 'Invalid assignment due date.',
        });
      }
    }

    const topic = await Topic.findOne({
      _id: topicId,
      schoolId,
      instructorId,
    });

    if (!topic) {
      return res.status(404).json({
        message: 'Topic not found or you do not have access to it.',
      });
    }

    const orderIndex = await getNextOrderIndex(Assignment, {
      schoolId,
      instructorId,
      topicId,
    });

    const assignment = await Assignment.create({
      schoolId,
      topicId,
      instructorId,
      title: String(title).trim(),
      instructions: instructions || '',
      dueDate: parsedDueDate,
      maxScore: parsedMaxScore,
      submissionType: selectedSubmissionType,
      isPublished: isPublished !== false,
      attachments: Array.isArray(attachments) ? attachments : [],
      questions: sanitizedQuestions,
      orderIndex,
    });

    // NEW: notify enrolled students.
    // ✨ FIX: use the shared resolver so compulsory subjects + subject-based
    // enrolment paths are honoured, not just legacy classSubject IDs.
    const studentIds = await resolveStudentsForClassSubject(schoolId, topic.classSubjectId);

    void notify({
      schoolId,
      recipientIds: studentIds,
      recipientRole: 'student',
      type: 'assignment_posted',
      title: `New assignment: ${assignment.title}`,
      message: assignment.dueDate
        ? `Posted in "${topic.title}". Due ${new Date(assignment.dueDate).toLocaleDateString()}.`
        : `Posted in "${topic.title}".`,
      relatedId: assignment._id,
      classSubjectId: topic.classSubjectId,
      link: 'assignments',
    });

    return res.status(201).json({
      message: 'Assignment created successfully.',
      assignment,
    });
  } catch (error) {
    console.error('[CREATE ASSIGNMENT ERROR]', error);
    return res.status(500).json({
      message: 'Failed to create assignment.',
    });
  }
};

// ---------------------------------------------------------
// ASSIGNMENTS: DELETE
// DELETE /api/instructor/assignments/:id
// Also deletes submissions for this assignment.
// ---------------------------------------------------------
exports.deleteTopicAssignment = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        message: 'Invalid assignment ID.',
      });
    }

    const assignment = await Assignment.findOneAndDelete({
      _id: id,
      schoolId,
      instructorId,
    });

    if (!assignment) {
      return res.status(404).json({
        message: 'Assignment not found.',
      });
    }

    await AssignmentSubmission.deleteMany({
      schoolId,
      assignmentId: assignment._id,
    });

    return res.status(200).json({
      message: 'Assignment and its submissions deleted successfully.',
    });
  } catch (error) {
    console.error('[DELETE ASSIGNMENT ERROR]', error);
    return res.status(500).json({
      message: 'Failed to delete assignment.',
    });
  }
};

// ---------------------------------------------------------
// ASSIGNMENTS: REORDER
// PATCH /api/instructor/assignments/:id/reorder
// ---------------------------------------------------------
exports.reorderTopicAssignment = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;
    const { id } = req.params;
    const { direction } = req.body;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        message: 'Invalid assignment ID.',
      });
    }

    const assignment = await Assignment.findOne({
      _id: id,
      schoolId,
      instructorId,
    }).select('topicId');

    if (!assignment) {
      return res.status(404).json({
        message: 'Assignment not found.',
      });
    }

    const result = await reorderOwnedRecords(
      Assignment,
      {
        schoolId,
        instructorId,
        topicId: assignment.topicId,
      },
      id,
      direction
    );

    if (result.error) {
      return res.status(400).json({ message: result.error });
    }

    return res.status(200).json({
      message: 'Assignment order updated.',
    });
  } catch (error) {
    console.error('[REORDER ASSIGNMENT ERROR]', error);
    return res.status(500).json({
      message: 'Failed to reorder assignment.',
    });
  }
};

// ---------------------------------------------------------
// ASSIGNMENTS: GET STUDENT SUBMISSIONS
// GET /api/instructor/assignments/:id/submissions
// ---------------------------------------------------------
exports.getAssignmentSubmissions = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        message: 'Invalid assignment ID.',
      });
    }

    const assignment = await Assignment.findOne({
      _id: id,
      schoolId,
      instructorId,
    }).lean();

    if (!assignment) {
      return res.status(404).json({
        message: 'Assignment not found.',
      });
    }

    const topic = await Topic.findOne({
      _id: assignment.topicId,
      schoolId,
      instructorId,
    }).lean();

    if (!topic) {
      return res.status(404).json({
        message: 'Assignment topic not found.',
      });
    }

    const classSubject = await ClassSubject.findOne({
      _id: topic.classSubjectId,
      schoolId,
      instructorId,
    }).lean();

    if (!classSubject) {
      return res.status(403).json({
        message: 'You are no longer assigned to this class subject.',
      });
    }

    // ✨ FIX: resolve student IDs via the shared helper — includes legacy
    // classSubject enrolment, canonical subject-based enrolment, AND a
    // full-stream fallback for compulsory subjects. This is what makes
    // the grading roster stop dropping students for compulsory subjects.
    const studentIds = await resolveStudentsForClassSubject(schoolId, classSubject);

    const students = studentIds.length
      ? await Staff.find({
          _id: { $in: studentIds },
          schoolId,
          streamId: classSubject.classStreamId,
          role: 'student',
        })
          .select('name email studentId photoUrl avatar')
          .sort({ name: 1 })
          .lean()
      : [];
    const rosterStudentIds = students.map((student) => student._id);
    const submissions = rosterStudentIds.length
      ? await AssignmentSubmission.find({
          schoolId,
          assignmentId: assignment._id,
          studentId: { $in: rosterStudentIds },
        }).lean()
      : [];

    const submissionByStudent = new Map(
      submissions.map((submission) => [
        String(submission.studentId),
        submission,
      ])
    );

    const roster = students.map((student) => ({
      student: {
        _id: student._id,
        name: student.name,
        email: student.email,
        admissionNumber: student.studentId,
        photoUrl: student.photoUrl,
        avatar: student.avatar,
      },
      submission:
        submissionByStudent.get(String(student._id)) || null,
    }));

    const gradedCount = submissions.filter(
      (submission) => submission.status === 'graded'
    ).length;

    return res.status(200).json({
      assignment: {
        _id: assignment._id,
        title: assignment.title,
        maxScore: assignment.maxScore,
      },
      summary: {
        submitted: submissions.length,
        graded: gradedCount,
        total: roster.length,
      },
      roster,
    });
  } catch (error) {
    console.error('[GET ASSIGNMENT SUBMISSIONS ERROR]', error);
    return res.status(500).json({
      message: 'Failed to load assignment submissions.',
    });
  }
};

// ---------------------------------------------------------
// SUBMISSIONS: GRADE
// PATCH /api/instructor/submissions/:id
// ---------------------------------------------------------
exports.gradeSubmission = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;
    const { id } = req.params;
    const { score, feedback } = req.body;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        message: 'Invalid submission ID.',
      });
    }

    const parsedScore = Number(score);

    if (score === undefined || score === null || score === '' ||
        !Number.isFinite(parsedScore)) {
      return res.status(400).json({
        message: 'A valid score is required.',
      });
    }

    const submission = await AssignmentSubmission.findOne({
      _id: id,
      schoolId,
    });

    if (!submission) {
      return res.status(404).json({
        message: 'Submission not found.',
      });
    }

    const assignment = await Assignment.findOne({
      _id: submission.assignmentId,
      schoolId,
      instructorId,
    });

    if (!assignment) {
      return res.status(403).json({
        message: 'You are not authorized to grade this submission.',
      });
    }

    if (parsedScore < 0 || parsedScore > assignment.maxScore) {
      return res.status(400).json({
        message: `Score must be between 0 and ${assignment.maxScore}.`,
      });
    }

    submission.score = parsedScore;
    submission.feedback = feedback || '';
    submission.status = 'graded';
    submission.gradedAt = new Date();
    submission.gradedBy = instructorId;

    await submission.save();

    // NEW: notify the student whose submission was graded.
    void notify({
      schoolId,
      recipientIds: [submission.studentId],
      recipientRole: 'student',
      type: 'assignment_graded',
      title: `Assignment graded: ${assignment.title}`,
      message: `Your submission was graded ${parsedScore}/${assignment.maxScore}.`,
      relatedId: submission.assignmentId,
      classSubjectId: null,
      link: 'assignments',
    });

    return res.status(200).json({
      message: 'Submission graded successfully.',
      submission,
    });
  } catch (error) {
    console.error('[GRADE SUBMISSION ERROR]', error);
    return res.status(500).json({
      message: 'Failed to grade submission.',
    });
  }
};