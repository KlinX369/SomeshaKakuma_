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
const Announcement = require('../models/Announcement');       // NEW
const Payment = require('../models/Payment');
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
// Writes BOTH enrolledClassSubjectIds (legacy) AND enrolledSubjectIds (canonical)
// =========================================================
exports.submitEnrollment = async (req, res) => {
  try {
    const studentId = req.user._id;
    const { choices } = req.body;
    if (!Array.isArray(choices)) {
      return res.status(400).json({ message: 'Enrollment choices must be provided as a list.' });
    }

    const student = await Staff.findById(studentId);
    if (!student || !student.classId || !student.streamId) {
      return res.status(400).json({ message: 'No class/stream assigned.' });
    }

    const clusters = await Cluster.find({ schoolId: req.user.schoolId, classId: student.classId }).lean();
    const clustersById = new Map(clusters.map((cluster) => [String(cluster._id), cluster]));
    const choicesByCluster = new Map();
    for (const cluster of clusters) {
      choicesByCluster.set(String(cluster._id), []);
    }
    for (const choice of choices) {
      if (
        !choice
        || !mongoose.isValidObjectId(choice.clusterId)
        || !mongoose.isValidObjectId(choice.classSubjectId)
        || !clustersById.has(String(choice.clusterId))
      ) {
        return res.status(400).json({ message: 'One or more enrollment choices are invalid.' });
      }
      choicesByCluster.get(String(choice.clusterId)).push(choice);
    }
    for (const cluster of clusters) {
      const clusterChoices = choicesByCluster.get(String(cluster._id));
      if (clusterChoices.length < cluster.minSelections || clusterChoices.length > cluster.maxSelections) {
        return res.status(400).json({ message: `Invalid selection for cluster: ${cluster.name}` });
      }
    }

    const mandatory = await ClassSubject.find({
      schoolId: req.user.schoolId,
      classStreamId: student.streamId,
      isMandatory: true
    }).select('_id subjectId').lean();
    const classSubjectIds = [...new Set(choices.map((choice) => String(choice.classSubjectId)))];
    if (classSubjectIds.length !== choices.length) {
      return res.status(400).json({ message: 'A subject cannot be selected more than once.' });
    }
    const selectedClassSubjects = classSubjectIds.length
      ? await ClassSubject.find({
        _id: { $in: classSubjectIds },
        schoolId: req.user.schoolId,
        classStreamId: student.streamId,
      }).select('_id subjectId').lean()
      : [];
    if (selectedClassSubjects.length !== classSubjectIds.length) {
      return res.status(403).json({ message: 'Selected subject is not offered in your stream.' });
    }
    const selectedById = new Map(selectedClassSubjects.map((classSubject) => [
      String(classSubject._id),
      classSubject,
    ]));
    for (const choice of choices) {
      const classSubject = selectedById.get(String(choice.classSubjectId));
      const cluster = clustersById.get(String(choice.clusterId));
      if (!cluster.subjectIds.some((subjectId) => String(subjectId) === String(classSubject.subjectId))) {
        return res.status(400).json({ message: 'Selected subject does not belong to its chosen cluster.' });
      }
    }

    const enrolledClassSubjectIds = new Set(mandatory.map((classSubject) => String(classSubject._id)));
    const enrolledSubjectIdSet = new Set(mandatory.map(m => String(m.subjectId)));
    const clusterChoicesToSave = choices.map((choice) => {
      const classSubject = selectedById.get(String(choice.classSubjectId));
      enrolledClassSubjectIds.add(String(classSubject._id));
      enrolledSubjectIdSet.add(String(classSubject.subjectId));
      return { clusterId: choice.clusterId, subjectId: classSubject.subjectId };
    });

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
        enrolledClassSubjectIds: Array.from(enrolledClassSubjectIds),
        enrolledSubjectIds: Array.from(enrolledSubjectIdSet).map((id) => new mongoose.Types.ObjectId(id)),
        clusterChoices: clusterChoicesToSave,
        status: 'complete'
      },
      { upsert: true, returnDocument: 'after' }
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

// =========================================================
// NEW: GET MY FEES — powers FeesTab
// totalAmount = sum of active FeeStructure.lineItems for this student's class+stream
// totalPaid   = sum of successful Payment.amount
// balance     = totalAmount - totalPaid
// =========================================================
exports.getMyFees = async (req, res) => {
  try {
    // Lazy-require so this file loads even if FeeStructure isn't created yet
    const FeeStructure = require('../models/FeeStructure');

    const studentId = req.user._id;
    const schoolId = req.user.schoolId;

    const student = await Staff.findById(studentId)
      .populate('classId', 'name')
      .populate('streamId', 'name')
      .lean();

    if (!student) return res.status(404).json({ message: 'Student not found.' });

    const structures = student.classId
      ? await FeeStructure.find({
          schoolId,
          classId: student.classId._id,
          isActive: true,
        }).lean()
      : [];

    const studentStreamId = String(student.streamId?._id || '');
    const applicable = structures.filter(f =>
      !f.streamId || String(f.streamId) === studentStreamId
    );

    const totalAmount = applicable.reduce((s, f) => s + (f.totalAmount || 0), 0);
    const breakdown = { schoolFees: 0, remedials: 0, other: 0 };
    applicable.forEach(f => (f.lineItems || []).forEach(item => {
      if (item.category === 'school-fee') breakdown.schoolFees += item.amount;
      else if (item.category === 'remedial') breakdown.remedials += item.amount;
      else breakdown.other += item.amount;
    }));

    const payments = await Payment.find({
      schoolId,
      studentId,
      status: 'success',
    }).sort({ paidAt: -1 }).lean();

    const totalPaid = payments.reduce((s, p) => s + p.amount, 0);

    const currentTerm = applicable[applicable.length - 1];

    res.status(200).json({
      currency: 'KES',
      totalAmount,
      totalPaid,
      balance: Math.max(0, totalAmount - totalPaid),
      breakdown,
      academicYear: currentTerm?.academicYear || String(new Date().getFullYear()),
      term: currentTerm?.term || 'Term 1',
      history: payments.map(p => ({
        _id: p._id,
        amount: p.amount,
        purpose: p.purpose,
        receipt: p.mpesaReceiptNumber || '',
        paidAt: p.paidAt || p.createdAt,
      })),
    });
  } catch (error) {
    console.error('[GET MY FEES ERROR]', error.message);
    res.status(500).json({ message: 'Failed to load fees.' });
  }
};

/* =========================================================
   GET MY FEES — sums FeeStructure + Charge transactions
   ========================================================= */
exports.getMyFees = async (req, res) => {
  try {
    const FeeStructure = require('../models/FeeStructure');
    const Payment = require('../models/Payment');
    const Transaction = require('../models/Transaction');

    const studentId = req.user._id;
    const schoolId = req.user.schoolId;

    const student = await Staff.findById(studentId)
      .populate('classId', 'name')
      .populate('streamId', 'name')
      .lean();
    if (!student) return res.status(404).json({ message: 'Student not found.' });

    const structures = student.classId
      ? await FeeStructure.find({
          schoolId,
          classId: student.classId._id,
          isActive: true,
        }).lean()
      : [];

    const studentStreamId = String(student.streamId?._id || '');
    const applicable = structures.filter(f =>
      !f.streamId || String(f.streamId) === studentStreamId
    );

    const structureTotal = applicable.reduce((s, f) => s + (f.totalAmount || 0), 0);
    const breakdown = { schoolFees: 0, remedials: 0, other: 0, libraryFines: 0 };
    applicable.forEach(f => (f.lineItems || []).forEach(item => {
      if (item.category === 'school-fee') breakdown.schoolFees += item.amount;
      else if (item.category === 'remedial') breakdown.remedials += item.amount;
      else breakdown.other += item.amount;
    }));

    // NEW: include library fine charges
    const charges = await Transaction.find({
      schoolId, studentId, type: 'Charge', status: 'Completed',
    }).lean();
    const chargeTotal = charges.reduce((s, c) => s + c.amount, 0);
    breakdown.libraryFines = chargeTotal;

    const totalAmount = structureTotal + chargeTotal;

    const payments = await Payment.find({
      schoolId, studentId, status: 'success',
    }).sort({ paidAt: -1 }).lean();
    const totalPaid = payments.reduce((s, p) => s + p.amount, 0);

    const currentTerm = applicable[applicable.length - 1];

    res.status(200).json({
      currency: 'KES',
      totalAmount,
      totalPaid,
      balance: Math.max(0, totalAmount - totalPaid),
      breakdown,
      academicYear: currentTerm?.academicYear || String(new Date().getFullYear()),
      term: currentTerm?.term || 'Term 1',
      history: payments.map(p => ({
        _id: p._id,
        amount: p.amount,
        purpose: p.purpose,
        receipt: p.mpesaReceiptNumber || '',
        paidAt: p.paidAt || p.createdAt,
      })),
      charges: charges.map(c => ({
        _id: c._id,
        amount: c.amount,
        description: c.description,
        date: c.date,
      })),
    });
  } catch (error) {
    console.error('[GET MY FEES ERROR]', error.message);
    res.status(500).json({ message: 'Failed to load fees.' });
  }
};

/* =========================================================
   NEW: GET MY ANNOUNCEMENTS
   Returns announcements visible to this student based on
   their class/stream and the announcement's audience rules.
   Only LIVE (and non-expired) announcements are returned.
   ========================================================= */
exports.getMyAnnouncements = async (req, res) => {
  try {
    const schoolId = req.user.schoolId;
    const studentId = req.user._id;

    const student = await Staff.findById(studentId).select('classId streamId role').lean();
    if (!student) return res.status(404).json({ message: 'Student not found.' });

    const now = new Date();

    // Build audience OR clauses — a student sees an announcement if ANY match
    const audienceOr = [
      { 'audience.type': 'all' },
      { 'audience.type': 'roles', 'audience.roles': 'student' },
      // Legacy announcements created before audience existed → treat as "all"
      { audience: { $exists: false } },
      { audience: null },
    ];
    if (student.classId) {
      audienceOr.push({ 'audience.type': 'classes', 'audience.classIds': student.classId });
    }
    if (student.streamId) {
      audienceOr.push({ 'audience.type': 'streams', 'audience.streamIds': student.streamId });
    }
    audienceOr.push({ 'audience.type': 'individuals', 'audience.userIds': studentId });

    const items = await Announcement.find({
      schoolId,
      $and: [
        // Status gate: only live (or legacy = missing status)
        { $or: [
          { status: 'live' },
          { status: { $exists: false } },
          { status: null },
        ]},
        // Publish gate: already published or no publishAt
        { $or: [
          { publishAt: null },
          { publishAt: { $exists: false } },
          { publishAt: { $lte: now } },
        ]},
        // Expiry gate: not expired
        { $or: [
          { expiresAt: null },
          { expiresAt: { $exists: false } },
          { expiresAt: { $gt: now } },
        ]},
        // Audience gate
        { $or: audienceOr },
      ],
    })
      .populate('createdBy', 'name email')
      .sort({ publishedAt: -1, createdAt: -1 })
      .limit(200)
      .lean();

    const mapped = items.map((a) => ({
      _id: a._id,
      title: a.title,
      content: a.content,
      priority: a.priority || 'normal',
      attachments: a.attachments || [],
      channels: a.channels || { inApp: true },
      publishedAt: a.publishedAt || a.createdAt,
      expiresAt: a.expiresAt || null,
      createdAt: a.createdAt,
      createdBy: a.createdBy ? { name: a.createdBy.name } : null,
      isReadByMe: (a.readBy || []).some((r) => String(r.userId) === String(studentId)),
    }));

    res.status(200).json({ items: mapped, total: mapped.length });
  } catch (error) {
    console.error('[GET MY ANNOUNCEMENTS ERROR]', error.message);
    res.status(500).json({ message: 'Failed to load announcements.' });
  }
};

/* =========================================================
   NEW: PATCH /api/student/announcements/:id/read
   Idempotent — pushes studentId into the Announcement's
   readBy array (used by sch-admin's reader-report UI).
   ========================================================= */
exports.markAnnouncementRead = async (req, res) => {
  try {
    const schoolId = req.user.schoolId;
    const studentId = req.user._id;

    const ann = await Announcement.findOne({ _id: req.params.id, schoolId });
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' });

    const already = (ann.readBy || []).some((r) => String(r.userId) === String(studentId));
    if (!already) {
      ann.readBy.push({ userId: studentId, readAt: new Date() });
      await ann.save();
    }
    res.status(200).json({ message: 'Marked as read.' });
  } catch (error) {
    console.error('[MARK ANNOUNCEMENT READ ERROR]', error.message);
    res.status(500).json({ message: 'Failed to mark as read.' });
  }
};