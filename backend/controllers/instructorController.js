const Exam = require('../models/Exam');
const Result = require('../models/Result');
const Attendance = require('../models/Attendance');
const GradingScale = require('../models/GradingScale');
const Staff = require('../models/Schema');
const Material = require('../models/Material'); // <-- NEW IMPORT

const getSchoolId = (req) => req.user.schoolId;

// Helper to auto-calculate grade based on Academic Admin's scale
const calculateGrade = (marks, scale) => {
  if (!scale || !scale.ranges) return { grade: 'N/A', points: 0 };
  for (const range of scale.ranges) {
    if (marks >= range.min && marks <= range.max) {
      return { grade: range.grade, points: range.points };
    }
  }
  return { grade: 'F', points: 0 };
};

// 1. Get Instructor's Classes & Exams
exports.getMyDashboard = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const instructorId = req.user._id;

    // Get exams created by this instructor OR Master exams for their stream
    const exams = await Exam.find({ schoolId, type: { $in: ['Class', 'Master'] } })
      .sort({ date: -1 });

    res.status(200).json({ exams });
  } catch (error) {
    res.status(500).json({ message: 'Failed to load dashboard.' });
  }
};

// 2. Submit Marks (For Class or Master Exams)
exports.submitMarks = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { examId, results } = req.body; 
    // results = [{ studentId, marksObtained }]

    const exam = await Exam.findOne({ _id: examId, schoolId });
    if (!exam) return res.status(404).json({ message: 'Exam not found.' });

    // Security: If it's a Master exam, Instructor CANNOT publish directly
    if (exam.type === 'Master') {
      exam.status = 'Grading'; 
    } else {
      exam.status = 'Grading'; // Instructor can later change to Published
    }
    await exam.save();

    // Fetch the active grading scale
    const scale = await GradingScale.findOne({ schoolId, isActive: true });

    // Save results
    for (const r of results) {
      const { grade, points } = calculateGrade(r.marksObtained, scale);
      
      await Result.findOneAndUpdate(
        { schoolId, examId, studentId: r.studentId },
        { marksObtained: r.marksObtained, grade, points },
        { upsert: true, new: true }
      );
    }

    res.status(200).json({ message: 'Marks saved successfully.', status: exam.status });
  } catch (error) {
    console.error('[SUBMIT MARKS ERROR]', error);
    res.status(500).json({ message: 'Failed to save marks.' });
  }
};

// 3. Publish Class Exam (Instructor only)
exports.publishClassExam = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { examId } = req.params;

    const exam = await Exam.findOne({ _id: examId, schoolId });
    if (!exam) return res.status(404).json({ message: 'Exam not found.' });

    if (exam.type !== 'Class') {
      return res.status(403).json({ message: 'Only Class exams can be published by instructors.' });
    }

    exam.status = 'Published';
    await exam.save();

    res.status(200).json({ message: 'Class results published to students.' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to publish exam.' });
  }
};

// 4. Attendance: Save
exports.saveAttendance = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { classId, date, records } = req.body;

    // Upsert attendance
    await Attendance.findOneAndUpdate(
      { schoolId, classId, date: new Date(date).setHours(0,0,0,0) },
      { instructorId: req.user._id, records },
      { upsert: true, new: true }
    );

    res.status(200).json({ message: 'Attendance saved.' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to save attendance.' });
  }
};

// =========================================================
// NEW: MATERIALS MANAGEMENT
// =========================================================

// 5. Create Material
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
      title,
      fileUrl,
      fileName,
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

// 6. Get Materials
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