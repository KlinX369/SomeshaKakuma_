const Subject = require('../models/Subject');
const Class = require('../models/Class');
const ClassStream = require('../models/ClassStream');
const ClassSubject = require('../models/ClassSubject');
const Cluster = require('../models/Cluster');
const Enrollment = require('../models/Enrollment');
const Department = require('../models/Department');
const Staff = require('../models/Schema');
const Result = require('../models/Result');
const Exam = require('../models/Exam');
const Attendance = require('../models/Attendance');

// =========================================================
// GUARD: Fails loudly if admin has no schoolId
// =========================================================
const getSchoolId = (req) => {
  const schoolId = req.user?.schoolId;
  if (!schoolId) {
    const err = new Error('Your account is not linked to a school. Contact your System Admin.');
    err.statusCode = 403;
    throw err;
  }
  return schoolId;
};

// =========================================================
// SUBJECTS
// =========================================================
exports.createSubject = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { name, code } = req.body;

    if (!name || !code) {
      return res.status(400).json({ message: 'Name and code are required.' });
    }

    const subject = new Subject({ schoolId, name: String(name).trim(), code: String(code).trim() });
    await subject.save();
    res.status(201).json(subject);
  } catch (error) {
    console.error('[CREATE SUBJECT ERROR]', error.message);
    if (error.code === 11000) return res.status(400).json({ message: 'Subject name already exists.' });
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to create subject.', detail: error.message });
  }
};

exports.getSubjects = async (req, res) => {
  try {
    const subjects = await Subject.find({ schoolId: getSchoolId(req) });
    res.status(200).json(subjects);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch subjects.' });
  }
};

// =========================================================
// CLASSES
// =========================================================
exports.createClass = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { name } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ message: 'Class name is required.' });
    }

    const newClass = new Class({ schoolId, name: String(name).trim() });
    await newClass.save();
    res.status(201).json(newClass);
  } catch (error) {
    // FULL diagnostic logging
    console.error('[CREATE CLASS ERROR]', {
      message: error.message,
      name: error.name,
      code: error.code,
      validationErrors: error.errors ? Object.keys(error.errors) : null,
      adminUserId: req.user?._id,
      adminEmail: req.user?.email,
      adminSchoolId: req.user?.schoolId,
      requestBody: req.body
    });

    if (error.code === 11000) return res.status(400).json({ message: 'A class with this name already exists.' });
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to create class.', detail: error.message });
  }
};

exports.getClasses = async (req, res) => {
  try {
    const classes = await Class.find({ schoolId: getSchoolId(req) });
    res.status(200).json(classes);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch classes.' });
  }
};

exports.deleteClass = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const hasStreams = await ClassStream.findOne({ classId: req.params.id, schoolId });
    if (hasStreams) return res.status(400).json({ message: 'Cannot delete class. Streams exist inside it.' });

    await Class.findOneAndDelete({ _id: req.params.id, schoolId });
    res.status(200).json({ message: 'Class deleted.' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete class.' });
  }
};

// =========================================================
// CLASS STREAMS
// =========================================================
exports.createStream = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { classId, name } = req.body;

    if (!classId || !name) {
      return res.status(400).json({ message: 'Class and stream name are required.' });
    }

    // Verify class belongs to this school
    const parentClass = await Class.findOne({ _id: classId, schoolId });
    if (!parentClass) return res.status(404).json({ message: 'Class not found in your school.' });

    const stream = new ClassStream({ schoolId, classId, name: String(name).trim() });
    await stream.save();

    // ✨ FIX: sync school-wide compulsory subjects into this new stream
    //         so rosters/materials work immediately without a re-save.
    try {
      const compulsory = await Subject.find({ schoolId, isCompulsory: true })
        .select('_id').lean();
      if (compulsory.length > 0) {
        await ClassSubject.insertMany(
          compulsory.map((s) => ({
            schoolId,
            classStreamId: stream._id,
            subjectId: s._id,
            instructorId: null,
            isMandatory: true,
          })),
          { ordered: false }
        ).catch(() => { /* ignore duplicate-key errors */ });
      }
    } catch (syncErr) {
      console.warn('[CREATE STREAM COMPULSORY SYNC WARN]', syncErr.message);
    }

    res.status(201).json(stream);
  } catch (error) {
    console.error('[CREATE STREAM ERROR]', error.message);
    if (error.code === 11000) return res.status(400).json({ message: 'Stream already exists for this class.' });
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to create stream.', detail: error.message });
  }
};

exports.getStreams = async (req, res) => {
  try {
    const streams = await ClassStream.find({ schoolId: getSchoolId(req) })
      .populate('classId', 'name');
    res.status(200).json(streams);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch streams.' });
  }
};

exports.deleteStream = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const hasSubjects = await ClassSubject.findOne({ classStreamId: req.params.id, schoolId });
    if (hasSubjects) return res.status(400).json({ message: 'Cannot delete stream. Subjects are assigned to it.' });

    await ClassStream.findOneAndDelete({ _id: req.params.id, schoolId });
    res.status(200).json({ message: 'Stream deleted.' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete stream.' });
  }
};

// =========================================================
// CLASS-SUBJECT ASSIGNMENTS
// =========================================================
exports.createClassSubject = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { classStreamId, subjectId, instructorId, isMandatory } = req.body;

    if (!classStreamId || !subjectId) {
      return res.status(400).json({ message: 'Stream and subject are required.' });
    }

    const cs = new ClassSubject({
      schoolId,
      classStreamId,
      subjectId,
      instructorId: instructorId || null,
      isMandatory: Boolean(isMandatory)
    });
    await cs.save();
    res.status(201).json(cs);
  } catch (error) {
    console.error('[CREATE CLASS-SUBJECT ERROR]', error.message);
    res.status(500).json({ message: 'Failed to assign subject.', detail: error.message });
  }
};

// BULK ASSIGN (single-click for all streams in a class)
exports.bulkAssignClassSubjects = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { classId, subjectId, instructorId, isMandatory } = req.body;

    if (!classId || !subjectId) {
      return res.status(400).json({ message: 'Class and subject are required.' });
    }

    // Find all streams in the class
    const streams = await ClassStream.find({ classId, schoolId });
    if (streams.length === 0) {
      return res.status(400).json({ message: 'No streams found for this class. Add streams first.' });
    }

    // Bulk upsert to all streams
    const bulkOps = streams.map(stream => ({
      updateOne: {
        filter: { schoolId, classStreamId: stream._id, subjectId },
        update: { $set: { instructorId: instructorId || null, isMandatory: Boolean(isMandatory) } },
        upsert: true
      }
    }));

    await ClassSubject.bulkWrite(bulkOps);
    res.status(200).json({ message: `Assigned to ${streams.length} streams successfully.` });
  } catch (error) {
    console.error('[BULK ASSIGN ERROR]', error.message);
    res.status(500).json({ message: 'Failed bulk assignment.', detail: error.message });
  }
};

exports.getClassSubjects = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const assignments = await ClassSubject.find({ schoolId })
      .populate({
        path: 'classStreamId',
        populate: { path: 'classId', select: 'name' }
      })
      .populate('subjectId', 'name')
      .populate('instructorId', 'name');
    res.status(200).json(assignments);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch assignments.' });
  }
};

// =========================================================
// CLUSTERS
// =========================================================
exports.createCluster = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { classId, name, minSelections, maxSelections, subjectIds } = req.body;

    if (!classId || !name || !Array.isArray(subjectIds) || subjectIds.length === 0) {
      return res.status(400).json({ message: 'Class, name, and at least one subject are required.' });
    }

    const min = Number(minSelections) || 1;
    const max = Number(maxSelections) || 1;

    if (min > max) return res.status(400).json({ message: 'Min selections cannot exceed max.' });
    if (subjectIds.length < max) {
      return res.status(400).json({ message: `Provide at least ${max} subjects for max=${max}.` });
    }

    const cluster = new Cluster({ schoolId, classId, name: String(name).trim(), minSelections: min, maxSelections: max, subjectIds });
    await cluster.save();
    res.status(201).json(cluster);
  } catch (error) {
    console.error('[CREATE CLUSTER ERROR]', error.message);
    res.status(500).json({ message: 'Failed to create cluster.', detail: error.message });
  }
};

exports.getClusters = async (req, res) => {
  try {
    const clusters = await Cluster.find({ schoolId: getSchoolId(req) })
      .populate('classId', 'name')
      .populate('subjectIds', 'name code');
    res.status(200).json(clusters);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch clusters.' });
  }
};

// =========================================================
// COMPULSORIES — ✨ FIX: fully materialise to ClassSubject + Enrollment
// =========================================================
exports.saveCompulsories = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { subjectIds } = req.body;

    if (!Array.isArray(subjectIds)) {
      return res.status(400).json({ message: 'subjectIds must be an array.' });
    }

    // Cross-tenant defense
    if (subjectIds.length > 0) {
      const owned = await Subject.countDocuments({ _id: { $in: subjectIds }, schoolId });
      if (owned !== subjectIds.length) {
        return res.status(400).json({ message: 'One or more subjects are not part of your school.' });
      }
    }

    // ---- 1. Reset then set the master flag on Subject ----
    await Subject.updateMany({ schoolId, isCompulsory: true }, { $set: { isCompulsory: false } });
    if (subjectIds.length > 0) {
      await Subject.updateMany({ _id: { $in: subjectIds }, schoolId }, { $set: { isCompulsory: true } });
    }

    // ---- 2. Sync ClassSubject.isMandatory to match ----
    // 2a. Demote any ClassSubject whose Subject is no longer compulsory.
    await ClassSubject.updateMany(
      { schoolId, subjectId: { $nin: subjectIds } },
      { $set: { isMandatory: false } }
    );

    // 2b. Ensure every compulsory subject has a ClassSubject (isMandatory: true)
    //     for every stream in the school.
    let classSubjectsCreated = 0;
    if (subjectIds.length > 0) {
      const streams = await ClassStream.find({ schoolId }).select('_id').lean();
      if (streams.length > 0) {
        const bulkOps = [];
        for (const stream of streams) {
          for (const subjectId of subjectIds) {
            bulkOps.push({
              updateOne: {
                filter: { schoolId, classStreamId: stream._id, subjectId },
                update: { $set: { isMandatory: true } },
                upsert: true,
              },
            });
          }
        }
        if (bulkOps.length > 0) {
          const result = await ClassSubject.bulkWrite(bulkOps, { ordered: false });
          classSubjectsCreated = (result.upsertedCount || 0);
        }
      }
    }

    // ---- 3. Seed existing students' enrollments with the new compulsories ----
    //     Populates BOTH canonical and legacy fields so every read path agrees.
    const compulsoryClassSubjects = await ClassSubject.find({
      schoolId,
      subjectId: { $in: subjectIds },
      isMandatory: true,
    }).select('_id classStreamId').lean();

    const csIdsByStream = new Map();
    compulsoryClassSubjects.forEach((cs) => {
      const key = String(cs.classStreamId);
      if (!csIdsByStream.has(key)) csIdsByStream.set(key, []);
      csIdsByStream.get(key).push(cs._id);
    });

    let enrollmentsUpdated = 0;
    if (subjectIds.length > 0 || compulsoryClassSubjects.length > 0) {
      const enrollments = await Enrollment.find({ schoolId })
        .select('_id streamId').lean();

      const enrollOps = enrollments.map((enr) => {
        const streamCSIds = csIdsByStream.get(String(enr.streamId)) || [];
        const add = {};
        if (subjectIds.length) add.enrolledSubjectIds = { $each: subjectIds };
        if (streamCSIds.length) add.enrolledClassSubjectIds = { $each: streamCSIds };
        if (Object.keys(add).length === 0) return null;
        return {
          updateOne: {
            filter: { _id: enr._id },
            update: { $addToSet: add },
          },
        };
      }).filter(Boolean);

      if (enrollOps.length > 0) {
        await Enrollment.bulkWrite(enrollOps, { ordered: false });
        enrollmentsUpdated = enrollOps.length;
      }
    }

    const updated = await Subject.find({ schoolId, isCompulsory: true });
    res.status(200).json({
      message: 'Compulsory subjects saved and synced to all students.',
      subjects: updated,
      synced: { classSubjectsCreated, enrollmentsUpdated },
    });
  } catch (error) {
    console.error('[SAVE COMPULSORIES ERROR]', error.message);
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to save compulsories.', detail: error.message });
  }
};

exports.getCompulsories = async (req, res) => {
  try {
    const subjects = await Subject.find({ schoolId: getSchoolId(req), isCompulsory: true });
    res.status(200).json(subjects);
  } catch (error) {
    console.error('[GET COMPULSORIES ERROR]', error.message);
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to fetch compulsories.' });
  }
};

// =========================================================
// DEPARTMENTS
// =========================================================
exports.createDepartment = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { name, description } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ message: 'Department name is required.' });
    }
    const dept = new Department({
      schoolId,
      name: String(name).trim(),
      description: String(description || '').trim(),
    });
    await dept.save();
    res.status(201).json(dept);
  } catch (error) {
    console.error('[CREATE DEPARTMENT ERROR]', error.message);
    if (error.code === 11000) return res.status(400).json({ message: 'Department name already exists.' });
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to create department.', detail: error.message });
  }
};

exports.getDepartments = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const departments = await Department.find({ schoolId }).sort({ name: 1 });
    res.status(200).json(departments);
  } catch (error) {
    console.error('[GET DEPARTMENTS ERROR]', error.message);
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to fetch departments.' });
  }
};

exports.updateDepartment = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { name, description } = req.body;
    const dept = await Department.findOne({ _id: req.params.id, schoolId });
    if (!dept) return res.status(404).json({ message: 'Department not found.' });
    if (name !== undefined) dept.name = String(name).trim();
    if (description !== undefined) dept.description = String(description).trim();
    await dept.save();
    res.status(200).json(dept);
  } catch (error) {
    console.error('[UPDATE DEPARTMENT ERROR]', error.message);
    if (error.code === 11000) return res.status(400).json({ message: 'Department name already exists.' });
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to update department.' });
  }
};

exports.deleteDepartment = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    // Detach any staff assigned to it
    await Schema.updateMany(
      { schoolId, departmentId: req.params.id },
      { $set: { departmentId: null } }
    );
    const deleted = await Department.findOneAndDelete({ _id: req.params.id, schoolId });
    if (!deleted) return res.status(404).json({ message: 'Department not found.' });
    res.status(200).json({ message: 'Department deleted.' });
  } catch (error) {
    console.error('[DELETE DEPARTMENT ERROR]', error.message);
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to delete department.' });
  }
};


// =========================================================
// NEW: GET CLASS STATS — stream count + per-stream brief
// GET /api/sch-admin/academics/classes/:id/stats
// =========================================================
exports.getClassStats = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const parentClass = await Class.findOne({ _id: req.params.id, schoolId }).lean();
    if (!parentClass) return res.status(404).json({ message: 'Class not found.' });

    const streams = await ClassStream.find({ schoolId, classId: parentClass._id })
      .populate('classId', 'name')
      .lean();

    const classTeacher = await Staff.findOne({
      schoolId, isClassTeacher: true, classTeacherClassId: parentClass._id,
    }).select('name email photoUrl avatar classTeacherStreamId').lean();

    res.status(200).json({
      class: { _id: parentClass._id, name: parentClass.name },
      classTeacher: classTeacher ? {
        name: classTeacher.name,
        email: classTeacher.email,
        photoUrl: classTeacher.photoUrl,
      } : null,
      streams: streams.map((s) => ({ _id: s._id, name: s.name })),
    });
  } catch (error) {
    console.error('[CLASS STATS ERROR]', error.message);
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to load class stats.' });
  }
};

// =========================================================
// NEW: GET STREAM STATS — for ClassNStreams.jsx
// GET /api/sch-admin/academics/streams/:id/stats
// =========================================================
exports.getStreamStats = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const stream = await ClassStream.findOne({ _id: req.params.id, schoolId })
      .populate('classId', 'name')
      .lean();
    if (!stream) return res.status(404).json({ message: 'Stream not found.' });

    const students = await Staff.find({ schoolId, streamId: stream._id, role: 'student' })
      .select('name email studentId gender photoUrl avatar streamId')
      .lean();
    const totalStudents = students.length;
    const genderDistribution = students.reduce((counts, student) => {
      const gender = String(student.gender || '').trim().toLowerCase();
      if (gender === 'male') counts.male += 1;
      else if (gender === 'female') counts.female += 1;
      else if (gender === 'other') counts.other += 1;
      else counts.unspecified += 1;
      return counts;
    }, { male: 0, female: 0, other: 0, unspecified: 0 });

    // Class teacher of this stream
    const classTeacher = await Staff.findOne({
      schoolId, isClassTeacher: true, classTeacherStreamId: stream._id,
    }).select('name email photoUrl avatar').lean();

    // Subjects offered in this stream + per-subject enrollment counts
    const [classSubjects, compulsorySubjects] = await Promise.all([
      ClassSubject.find({ schoolId, classStreamId: stream._id })
        .populate('subjectId', 'name code isCompulsory')
        .lean(),
      Subject.find({ schoolId, isCompulsory: true })
        .select('name code isCompulsory')
        .lean(),
    ]);

    const subjectById = new Map();
    classSubjects.forEach((classSubject) => {
      if (classSubject.subjectId?._id) {
        subjectById.set(String(classSubject.subjectId._id), classSubject);
      }
    });
    compulsorySubjects.forEach((subject) => {
      if (!subjectById.has(String(subject._id))) {
        subjectById.set(String(subject._id), {
          _id: null,
          isMandatory: true,
          subjectId: subject,
        });
      }
    });
    const rosterStudentIds = new Set(students.map((student) => String(student._id)));
    const studentById = new Map(students.map((student) => [String(student._id), student]));
    const optionalSubjects = [...subjectById.values()].filter((classSubject) => (
      !classSubject.isMandatory && !classSubject.subjectId?.isCompulsory
    ));
    const optionalSubjectIds = new Set(optionalSubjects.map((classSubject) => String(classSubject.subjectId._id)));
    const optionalClassSubjectIds = new Map(
      optionalSubjects
        .filter((classSubject) => classSubject._id)
        .map((classSubject) => [String(classSubject._id), String(classSubject.subjectId._id)])
    );
    const enrollmentConditions = [];
    if (optionalSubjectIds.size) {
      enrollmentConditions.push({ enrolledSubjectIds: { $in: [...optionalSubjectIds] } });
    }
    if (optionalClassSubjectIds.size) {
      enrollmentConditions.push({ enrolledClassSubjectIds: { $in: [...optionalClassSubjectIds.keys()] } });
    }
    const enrollmentRows = enrollmentConditions.length
      ? await Enrollment.find({
        schoolId,
        streamId: stream._id,
        $or: enrollmentConditions,
      }).select('studentId enrolledSubjectIds enrolledClassSubjectIds').lean()
      : [];
    const enrolledStudentsBySubject = new Map(
      [...optionalSubjectIds].map((subjectId) => [subjectId, new Set()])
    );
    enrollmentRows.forEach((enrollment) => {
      const studentId = String(enrollment.studentId);
      if (!rosterStudentIds.has(studentId)) return;
      (enrollment.enrolledSubjectIds || []).forEach((subjectId) => {
        const key = String(subjectId);
        if (enrolledStudentsBySubject.has(key)) enrolledStudentsBySubject.get(key).add(studentId);
      });
      (enrollment.enrolledClassSubjectIds || []).forEach((classSubjectId) => {
        const subjectId = optionalClassSubjectIds.get(String(classSubjectId));
        if (subjectId) enrolledStudentsBySubject.get(subjectId).add(studentId);
      });
    });

    const subjectBreakdown = [...subjectById.values()].map((cs) => {
      const subject = cs.subjectId;
      const isMandatory = Boolean(cs.isMandatory || subject?.isCompulsory);
      const subjectStudents = isMandatory
        ? students
        : [...(enrolledStudentsBySubject.get(String(subject._id)) || [])]
          .map((studentId) => studentById.get(studentId))
          .filter(Boolean);

      const count = subjectStudents.length;
      return {
        classSubjectId: cs._id || null,
        subjectId: subject?._id,
        name: subject?.name || 'Unknown',
        code: subject?.code || '',
        isMandatory,
        enrolledCount: count,
        percentage: totalStudents > 0 ? Math.round((count / totalStudents) * 100) : 0,
        students: subjectStudents.map((student) => ({
          _id: student._id,
          name: student.name,
          email: student.email || '',
          studentId: student.studentId || '',
          gender: student.gender || '',
          photoUrl: student.photoUrl || student.avatar || '',
        })),
      };
    });
    subjectBreakdown.sort((a, b) => {
      if (a.isMandatory !== b.isMandatory) return a.isMandatory ? -1 : 1;
      return b.enrolledCount - a.enrolledCount;
    });

    // Performance over time — average marks per exam for this stream
    const streamStudentIds = students.map((s) => s._id);
    const results = await Result.find({ schoolId, studentId: { $in: streamStudentIds } })
      .populate('examId', 'title subject date maxMarks')
      .lean();

    const examMap = new Map();
    results.forEach((r) => {
      if (!r.examId) return;
      const key = String(r.examId._id);
      if (!examMap.has(key)) {
        examMap.set(key, {
          examId: r.examId._id,
          title: r.examId.title,
          subject: r.examId.subject,
          date: r.examId.date,
          maxMarks: r.examId.maxMarks,
          scores: [],
        });
      }
      examMap.get(key).scores.push(r.marksObtained);
    });

    const performance = Array.from(examMap.values())
      .map((e) => ({
        examTitle: e.title,
        subject: e.subject,
        date: e.date,
        averageMarks: e.scores.reduce((a, b) => a + b, 0) / e.scores.length,
        averagePercentage: e.maxMarks > 0
          ? Math.round(((e.scores.reduce((a, b) => a + b, 0) / e.scores.length) / e.maxMarks) * 100)
          : 0,
        studentsGraded: e.scores.length,
      }))
      .sort((a, b) => new Date(a.date) - new Date(b.date));

    res.status(200).json({
      stream: {
        _id: stream._id,
        name: stream.name,
        className: stream.classId?.name || '',
        label: `${stream.classId?.name || ''} ${stream.name || ''}`.trim(),
      },
      totalStudents,
      genderDistribution: {
        ...genderDistribution,
        other: genderDistribution.other + genderDistribution.unspecified,
      },
      classTeacher: classTeacher ? {
        name: classTeacher.name,
        email: classTeacher.email,
        photoUrl: classTeacher.photoUrl,
        avatar: classTeacher.avatar,
      } : null,
      subjects: subjectBreakdown,
      performance,
    });
  } catch (error) {
    console.error('[STREAM STATS ERROR]', error.message);
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to load stream stats.' });
  }
};