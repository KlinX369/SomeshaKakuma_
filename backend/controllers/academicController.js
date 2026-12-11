const Exam = require('../models/Exam');
const Result = require('../models/Result');
const Curriculum = require('../models/Curriculum');
const GradingScale = require('../models/GradingScale');
const Staff = require('../models/Schema');
const ClassSubject = require('../models/ClassSubject');
const ClassStream = require('../models/ClassStream');

const getSchoolId = (req) => req.user.schoolId;

// Grade helper — expects a percentage (0–100), matching default CBC scale
const calculateGrade = (percentage, scale) => {
  if (!scale || !Array.isArray(scale.ranges)) return { grade: 'N/A', points: 0 };
  for (const range of scale.ranges) {
    if (percentage >= range.min && percentage <= range.max) {
      return { grade: range.grade, points: range.points };
    }
  }
  return { grade: 'F', points: 0 };
};

// 1. Get Stats & Charts (unchanged)
exports.getStats = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const totalExams = await Exam.countDocuments({ schoolId });

    const avgAgg = await Result.aggregate([
      { $match: { schoolId } },
      { $group: { _id: null, avgScore: { $avg: '$marksObtained' } } }
    ]);
    const averageScore = avgAgg.length > 0 ? Math.round(avgAgg[0].avgScore) : 0;

    const grades = await Result.aggregate([
      { $match: { schoolId } },
      { $group: { _id: '$grade', count: { $sum: 1 } } }
    ]);

    res.status(200).json({
      totalExams,
      averageScore,
      passRate: averageScore > 50 ? '100%' : '0%',
      grades
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to load academic stats.' });
  }
};

// 2. Get all exams (populated so the frontend can display stream names)
exports.getExams = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const exams = await Exam.find({ schoolId })
      .populate({ path: 'classStreams', select: 'name classId', populate: { path: 'classId', select: 'name' } })
      .populate('createdBy', 'name')
      .sort({ date: -1 })
      .lean();
    res.status(200).json(exams);
  } catch (error) {
    console.error('[GET EXAMS ERROR]', error);
    res.status(500).json({ message: 'Failed to load exams.' });
  }
};

// 3. Create Master/Class exam (NOW respects type + classStreams from body)
exports.createExam = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { title, academicYear, term, date, maxMarks, type, classStreams, classes } = req.body;

    if (!title || !academicYear || !term || !date) {
      return res.status(400).json({ message: 'Title, academic year, term, and date are required.' });
    }
    if (!Array.isArray(classStreams) || classStreams.length === 0) {
      return res.status(400).json({ message: 'At least one class stream must be selected.' });
    }

    const validType = ['Class', 'Master'].includes(type) ? type : 'Master';

    // Sanity check: every streamId must belong to this school
    const streamDocs = await ClassStream.find({ _id: { $in: classStreams }, schoolId }).select('_id classId').lean();
    if (streamDocs.length !== classStreams.length) {
      return res.status(400).json({ message: 'One or more class streams are invalid.' });
    }

    // Derive legacy `classes` from streams unless explicitly supplied
    const derivedClasses = classes && classes.length
      ? classes
      : [...new Set(streamDocs.map(s => String(s.classId)).filter(Boolean))];

    const parsedMax = Number(maxMarks);
    const finalMax = Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : 100;

    const exam = await Exam.create({
      schoolId,
      title: String(title).trim(),
      academicYear: String(academicYear).trim(),
      term: String(term).trim(),
      type: validType,
      classStreams,
      classes: derivedClasses,
      maxMarks: finalMax,
      date: new Date(date),
      status: 'Draft',
      createdBy: req.user._id,
    });

    res.status(201).json({ message: 'Exam created.', exam });
  } catch (error) {
    console.error('[CREATE EXAM ERROR]', error);
    res.status(500).json({ message: 'Failed to create exam.' });
  }
};

// 4. Update an exam (only Draft — Published is immutable)
exports.updateExam = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { examId } = req.params;

    const exam = await Exam.findOne({ _id: examId, schoolId });
    if (!exam) return res.status(404).json({ message: 'Exam not found.' });
    if (exam.status === 'Published') {
      return res.status(403).json({ message: 'Published exams are immutable.' });
    }

    const editable = ['title', 'academicYear', 'term', 'date', 'maxMarks', 'classStreams', 'type'];
    editable.forEach(k => {
      if (req.body[k] !== undefined) exam[k] = req.body[k];
    });

    await exam.save();
    res.status(200).json({ message: 'Exam updated.', exam });
  } catch (error) {
    console.error('[UPDATE EXAM ERROR]', error);
    res.status(500).json({ message: 'Failed to update exam.' });
  }
};

// 5. Delete an exam (only Draft)
exports.deleteExam = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { examId } = req.params;

    const exam = await Exam.findOne({ _id: examId, schoolId });
    if (!exam) return res.status(404).json({ message: 'Exam not found.' });
    if (exam.status === 'Published') {
      return res.status(403).json({ message: 'Published exams cannot be deleted.' });
    }

    // Clean up any orphaned results (in case marks were submitted while Draft)
    await Result.deleteMany({ schoolId, examId: exam._id });
    await exam.deleteOne();

    res.status(200).json({ message: 'Exam deleted.' });
  } catch (error) {
    console.error('[DELETE EXAM ERROR]', error);
    res.status(500).json({ message: 'Failed to delete exam.' });
  }
};

// 6. Publish Master Exam — locks instructors out
exports.publishMasterExam = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { examId } = req.params;

    const exam = await Exam.findOne({ _id: examId, schoolId });
    if (!exam) return res.status(404).json({ message: 'Exam not found.' });

    if (exam.status === 'Published') {
      return res.status(400).json({ message: 'Exam is already published.' });
    }

    exam.status = 'Published';
    exam.publishedAt = new Date();
    exam.publishedBy = req.user._id;
    await exam.save();

    res.status(200).json({ message: 'Exam published. Instructors are now locked out.' });
  } catch (error) {
    console.error('[PUBLISH EXAM ERROR]', error);
    res.status(500).json({ message: 'Failed to publish exam.' });
  }
};

// 7. Rankings (unchanged)
exports.getRankings = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { examId } = req.query;
    if (!examId) return res.status(400).json({ message: 'Exam ID required.' });

    const results = await Result.find({ schoolId, examId })
      .populate('studentId', 'name email')
      .sort({ marksObtained: -1 })
      .limit(20);

    const rankings = results.map((r, index) => ({
      rank: index + 1,
      studentName: r.studentId?.name || 'Unknown',
      marks: r.marksObtained,
      grade: r.grade,
      points: r.points
    }));

    res.status(200).json(rankings);
  } catch (error) {
    res.status(500).json({ message: 'Failed to load rankings.' });
  }
};

// 8. Curriculum (unchanged)
exports.getCurriculum = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const curriculum = await Curriculum.find({ schoolId }).populate('instructorId', 'name');
    res.status(200).json(curriculum);
  } catch (error) {
    res.status(500).json({ message: 'Failed to load curriculum.' });
  }
};

exports.updateCurriculum = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { id } = req.params;
    const { status } = req.body;

    const topic = await Curriculum.findOneAndUpdate(
      { _id: id, schoolId },
      { status },
      { returnDocument: 'after' }
    );

    if (!topic) return res.status(404).json({ message: 'Topic not found.' });
    res.status(200).json({ message: 'Status updated.', topic });
  } catch (error) {
    res.status(500).json({ message: 'Failed to update curriculum.' });
  }
};

// 9. Grading Scale (unchanged)
exports.getGradingScale = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    let scale = await GradingScale.findOne({ schoolId, isActive: true });

    if (!scale) {
      scale = {
        name: 'Default CBC Scale',
        ranges: [
          { min: 80, max: 100, grade: 'EE', points: 4 },
          { min: 60, max: 79, grade: 'ME', points: 3 },
          { min: 40, max: 59, grade: 'AE', points: 2 },
          { min: 0, max: 39, grade: 'BE', points: 1 }
        ]
      };
    }
    res.status(200).json(scale);
  } catch (error) {
    res.status(500).json({ message: 'Failed to load grading scale.' });
  }
};

exports.updateGradingScale = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { name, ranges } = req.body;

    await GradingScale.findOneAndUpdate(
      { schoolId, isActive: true },
      { name, ranges, isActive: true },
      { upsert: true, returnDocument: 'after' }
    );

    res.status(200).json({ message: 'Grading scale updated successfully.' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to update grading scale.' });
  }
};

// 10. Exam Matrix — the consolidated, real-time view
//     GET /api/academic/exams/:examId/class/:classStreamId/matrix
exports.getExamMatrix = async (req, res) => {
  try {
    const schoolId = req.user.schoolId;
    const { examId, classStreamId } = req.params;

    // Verify exam belongs to this school
    const exam = await Exam.findOne({ _id: examId, schoolId }).lean();
    if (!exam) return res.status(404).json({ message: 'Exam not found.' });

    // Verify stream belongs to this school
    const stream = await ClassStream.findOne({ _id: classStreamId, schoolId })
      .populate('classId', 'name')
      .lean();
    if (!stream) return res.status(404).json({ message: 'Class stream not found.' });

    // Fetch grading scale once
    let scale = await GradingScale.findOne({ schoolId, isActive: true }).lean();
    if (!scale) {
      scale = {
        ranges: [
          { min: 80, max: 100, grade: 'EE', points: 4 },
          { min: 60, max: 79, grade: 'ME', points: 3 },
          { min: 40, max: 59, grade: 'AE', points: 2 },
          { min: 0, max: 39, grade: 'BE', points: 1 }
        ]
      };
    }

    // 1. Students in this stream
    const students = await Staff.find({ schoolId, streamId: classStreamId, role: 'student' })
      .select('name studentId admissionNumber')
      .sort({ name: 1 })
      .lean();

    // 2. Subjects taught in this stream (via ClassSubject)
    const classSubjects = await ClassSubject.find({ schoolId, classStreamId })
      .populate('subjectId', 'name code')
      .lean();

    const subjects = classSubjects
      .filter(cs => cs.subjectId)
      .map(cs => ({
        _id: cs.subjectId._id,
        name: cs.subjectId.name,
        code: cs.subjectId.code,
      }));

    // 3. All results for this exam in this stream
    const results = await Result.find({ schoolId, examId, classStreamId }).lean();

    const resultByStudentSubject = new Map();
    results.forEach(r => {
      resultByStudentSubject.set(`${r.studentId}_${r.subjectId}`, r);
    });

    // 4. Build the matrix
    const matrix = students.map(student => {
      const studentResults = {};
      let totalObtained = 0;
      let markedCount = 0;

      subjects.forEach(sub => {
        const key = `${student._id}_${sub._id}`;
        const res = resultByStudentSubject.get(key);
        if (res) {
          studentResults[sub._id] = {
            marks: res.marksObtained,
            grade: res.grade,
            points: res.points,
          };
          totalObtained += res.marksObtained;
          markedCount += 1;
        } else {
          studentResults[sub._id] = null;
        }
      });

      // Average computed only over subjects the student has marks for
      const average = markedCount > 0 ? totalObtained / markedCount : 0;
      const percentage = (average / exam.maxMarks) * 100;
      const aggregate = calculateGrade(percentage, scale);

      return {
        student: {
          ...student,
          id: student._id,
          admissionNumber: student.studentId || student.admissionNumber || '—',
        },
        marks: studentResults,
        totalObtained,
        totalMax: markedCount * exam.maxMarks,
        average: Math.round(average * 100) / 100,
        percentage: Math.round(percentage * 100) / 100,
        grade: aggregate.grade,
        points: aggregate.points,
        markedSubjects: markedCount,
      };
    });

    res.status(200).json({
      exam: {
        _id: exam._id,
        title: exam.title,
        term: exam.term,
        academicYear: exam.academicYear,
        maxMarks: exam.maxMarks,
        status: exam.status,
      },
      stream: {
        _id: stream._id,
        name: stream.name,
        className: stream.classId?.name || '',
      },
      subjects,
      matrix,
    });
  } catch (error) {
    console.error('[EXAM MATRIX ERROR]', error);
    res.status(500).json({ message: 'Failed to load exam matrix.' });
  }
};