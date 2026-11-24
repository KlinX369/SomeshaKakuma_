const mongoose = require('mongoose');
const Class = require('../models/Class');
const ClassStream = require('../models/ClassStream');
const ClassSubject = require('../models/ClassSubject');
const Subject = require('../models/Subject');
const Cluster = require('../models/Cluster');
const Enrollment = require('../models/Enrollment');
const School = require('../models/School');
const Result = require('../models/Result');
const Attendance = require('../models/Attendance');
const Staff = require('../models/Schema');

exports.getEnrollmentSetup = async (req, res) => {
  try {
    const student = await Staff.findById(req.user._id)
      .populate('classId', 'name')
      .populate('streamId', 'name');

    if (!student || !student.classId || !student.streamId) {
      return res.status(400).json({ message: 'You are not assigned to a class/stream. Contact admin.' });
    }

    const classSubjects = await ClassSubject.find({
      schoolId: req.user.schoolId,
      classStreamId: student.streamId._id
    }).populate('subjectId', 'name');

    const mandatory = classSubjects.filter(cs => cs.isMandatory);

    const clusters = await Cluster.find({
      schoolId: req.user.schoolId,
      classId: student.classId._id
    }).populate('subjectIds', 'name');

    const optionalClusters = clusters.map(cluster => {
      const availableInStream = classSubjects.filter(cs =>
        !cs.isMandatory &&
        cluster.subjectIds.some(s => s._id.toString() === cs.subjectId._id.toString())
      );

      return {
        clusterId: cluster._id,
        clusterName: cluster.name,
        minSelections: cluster.minSelections,
        maxSelections: cluster.maxSelections,
        subjects: availableInStream.map(cs => ({
          classSubjectId: cs._id,
          subjectId: cs.subjectId._id,
          name: cs.subjectId.name
        }))
      };
    }).filter(c => c.subjects.length > 0);

    res.status(200).json({
      student: {
        name: student.name,
        email: student.email,
        class: `${student.classId.name} ${student.streamId.name}`
      },
      mandatorySubjects: mandatory.map(m => ({ classSubjectId: m._id, name: m.subjectId.name })),
      optionalClusters
    });
  } catch (error) {
    console.error('[ENROLLMENT SETUP ERROR]', error);
    res.status(500).json({ message: 'Failed to load enrollment form.' });
  }
};

// =========================================================
// SUBMIT ENROLLMENT — self-enrollment path
// Now writes BOTH enrolledClassSubjectIds (legacy) AND enrolledSubjectIds (canonical)
// =========================================================
exports.submitEnrollment = async (req, res) => {
  try {
    const studentId = req.user._id;
    const { choices } = req.body;

    const student = await Staff.findById(studentId);
    if (!student.classId || !student.streamId) {
      return res.status(400).json({ message: 'No class/stream assigned.' });
    }

    const clusters = await Cluster.find({ classId: student.classId });
    for (const cluster of clusters) {
      const clusterChoices = choices.filter(c => c.clusterId === cluster._id.toString());
      if (clusterChoices.length < cluster.minSelections || clusterChoices.length > cluster.maxSelections) {
        return res.status(400).json({ message: `Invalid selection for cluster: ${cluster.name}` });
      }
    }

    const mandatory = await ClassSubject.find({
      classStreamId: student.streamId,
      isMandatory: true
    });
    const enrolledIds = mandatory.map(m => m._id);
    const enrolledSubjectIdSet = new Set(mandatory.map(m => String(m.subjectId)));
    const clusterChoicesToSave = [];

    for (const c of choices) {
      const cs = await ClassSubject.findOne({
        _id: c.classSubjectId,
        schoolId: req.user.schoolId,
        classStreamId: student.streamId
      });
      if (!cs) {
        return res.status(403).json({ message: 'Selected subject is not offered in your stream.' });
      }
      enrolledIds.push(cs._id);
      enrolledSubjectIdSet.add(String(cs.subjectId));
      clusterChoicesToSave.push({ clusterId: c.clusterId, subjectId: cs.subjectId });
    }

    // Auto-include all school-wide compulsory subjects
    const compulsory = await Subject.find({
      schoolId: req.user.schoolId, isCompulsory: true
    }).select('_id').lean();
    for (const s of compulsory) enrolledSubjectIdSet.add(String(s._id));

    await Enrollment.findOneAndUpdate(
      { studentId },
      {
        schoolId: student.schoolId,
        classId: student.classId,
        streamId: student.streamId,
        enrolledClassSubjectIds: enrolledIds,
        enrolledSubjectIds: Array.from(enrolledSubjectIdSet).map((id) => new mongoose.Types.ObjectId(id)),
        clusterChoices: clusterChoicesToSave,
        status: 'complete'
      },
      { upsert: true, new: true }
    );

    student.hasCompletedEnrollment = true;
    await student.save();

    res.status(200).json({ message: 'Enrollment successful!' });
  } catch (error) {
    console.error('[SUBMIT ENROLLMENT ERROR]', error);
    res.status(500).json({ message: 'Failed to submit enrollment.' });
  }
};

// =========================================================
// GET MY PROFILE — returns subjects in new shape
// =========================================================
exports.getMyProfile = async (req, res) => {
  try {
    const student = await Staff.findById(req.user._id)
      .populate('classId', 'name')
      .populate('streamId', 'name')
      .lean();

    if (!student || student.role !== 'student') {
      return res.status(403).json({ message: 'Not a student account.' });
    }

    const school = student.schoolId
      ? await School.findById(student.schoolId).select('name code').lean()
      : null;

    const enrollment = await Enrollment.findOne({ studentId: student._id }).lean();

    // Resolve enrolled Subject IDs (new field first, legacy fallback)
    let enrolledSubjectIds = (enrollment?.enrolledSubjectIds || []).map((id) => String(id));
    if (enrolledSubjectIds.length === 0 && (enrollment?.enrolledClassSubjectIds || []).length) {
      const legacy = await ClassSubject.find({ _id: { $in: enrollment.enrolledClassSubjectIds } })
        .select('subjectId').lean();
      enrolledSubjectIds = legacy.map((l) => String(l.subjectId));
    }

    // Auto-include compulsory subjects
    const compulsory = await Subject.find({ schoolId: student.schoolId, isCompulsory: true })
      .select('_id').lean();
    const unionSet = new Set([...enrolledSubjectIds, ...compulsory.map((s) => String(s._id))]);
    const unionIds = Array.from(unionSet);

    let subjects = [];
    if (unionIds.length > 0) {
      const subjectDocs = await Subject.find({ _id: { $in: unionIds } })
        .select('name code isCompulsory').lean();
      const subjectById = new Map(subjectDocs.map((s) => [String(s._id), s]));

      const studentClassId = student.classId?._id || student.classId;
      const classClusters = studentClassId
        ? await Cluster.find({ schoolId: student.schoolId, classId: studentClassId })
            .populate('subjectIds', 'name').lean()
        : [];
      const findCluster = (sid) =>
        classClusters.find((c) => (c.subjectIds || []).some((s) => String(s._id || s) === sid)) || null;

      subjects = unionIds
        .map((sid) => {
          const subj = subjectById.get(sid);
          if (!subj) return null;
          const cluster = findCluster(sid);
          return {
            subjectId: subj._id,
            name: subj.name || 'Unknown',
            code: subj.code || '',
            isMandatory: Boolean(subj.isCompulsory),
            clusterId: cluster ? cluster._id : null,
            clusterName: cluster ? cluster.name : null,
          };
        })
        .filter(Boolean);

      subjects.sort((a, b) => {
        if (a.isMandatory !== b.isMandatory) return a.isMandatory ? -1 : 1;
        return (a.name || '').localeCompare(b.name || '');
      });
    }

    const safe = {
      name: student.name || '',
      email: student.email || '',
      admissionNumber: student.studentId || '',
      dateOfBirth: student.dateOfBirth || null,
      gender: student.gender || '',
      nationality: student.nationality || '',
      photoUrl: student.photoUrl || '',
      studentPhone: student.studentPhone || '',
      personalEmail: student.personalEmail || '',
      guardianName: student.guardianName || '',
      guardianPhone: student.guardianPhone || '',
      guardianEmail: student.guardianEmail || '',
      guardianRelationship: student.guardianRelationship || '',
      admissionDate: student.admissionDate || null,
      medicalCondition: student.medicalCondition || '',
      medicalRecommendation: student.medicalRecommendation || '',
      class: student.classId?.name || null,
      classId: student.classId?._id || null,
      stream: student.streamId?.name || null,
      streamId: student.streamId?._id || null,
      school: school ? { name: school.name, code: school.code } : null,
      hasCompletedEnrollment: Boolean(student.hasCompletedEnrollment),
      isActive: Boolean(student.isActive),
      isVerified: Boolean(student.isVerified),
      createdAt: student.createdAt,
      subjects,
    };

    res.status(200).json({ student: safe });
  } catch (error) {
    console.error('[GET MY PROFILE ERROR]', error.message);
    res.status(500).json({ message: 'Failed to load profile.' });
  }
};

exports.getMyGrades = async (req, res) => {
  try {
    const studentId = req.user._id;
    const schoolId = req.user.schoolId;

    const results = await Result.find({ studentId, schoolId })
      .populate('examId', 'title subject stream date maxMarks type status')
      .sort({ createdAt: -1 })
      .lean();

    const visible = results.filter(
      (r) => r.examId && ['Published', 'Grading'].includes(r.examId.status)
    );

    const grades = visible.map((r) => ({
      examTitle: r.examId.title,
      subject: r.examId.subject,
      date: r.examId.date,
      maxMarks: r.examId.maxMarks,
      marksObtained: r.marksObtained,
      grade: r.grade,
      points: r.points,
      percentage: r.examId.maxMarks
        ? Math.round((r.marksObtained / r.examId.maxMarks) * 100)
        : 0,
    }));

    const total = grades.length;
    const averagePercentage =
      total > 0
        ? Math.round(grades.reduce((s, g) => s + g.percentage, 0) / total)
        : 0;

    const rank = { EE: 4, ME: 3, AE: 2, BE: 1, F: 0, 'N/A': 0 };
    const bestGrade = grades.reduce(
      (best, g) => ((rank[g.grade] || 0) > (rank[best] || 0) ? g.grade : best),
      'N/A'
    );

    res.status(200).json({
      grades,
      summary: { total, averagePercentage, bestGrade },
    });
  } catch (error) {
    console.error('[GET MY GRADES ERROR]', error.message);
    res.status(500).json({ message: 'Failed to load grades.' });
  }
};

exports.getMyAttendance = async (req, res) => {
  try {
    const studentId = req.user._id;
    const schoolId = req.user.schoolId;

    const records = await Attendance.find({
      schoolId,
      'records.studentId': studentId,
    })
      .populate('instructorId', 'name')
      .sort({ date: -1 })
      .lean();

    const items = records
      .map((r) => {
        const entry = (r.records || []).find(
          (x) => String(x.studentId) === String(studentId)
        );
        if (!entry) return null;
        return {
          date: r.date,
          status: entry.status,
          instructor: r.instructorId?.name || '—',
          classId: r.classId,
        };
      })
      .filter(Boolean);

    const total = items.length;
    const present = items.filter((i) => i.status === 'Present').length;
    const absent = items.filter((i) => i.status === 'Absent').length;
    const excused = items.filter((i) => i.status === 'Excused').length;
    const attendanceRate = total > 0 ? Math.round((present / total) * 100) : 0;

    res.status(200).json({
      records: items,
      summary: { total, present, absent, excused, attendanceRate },
    });
  } catch (error) {
    console.error('[GET MY ATTENDANCE ERROR]', error.message);
    res.status(500).json({ message: 'Failed to load attendance.' });
  }
};