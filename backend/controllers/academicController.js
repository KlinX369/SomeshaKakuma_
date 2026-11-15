const Exam = require('../models/Exam');
const Result = require('../models/Result');
const Curriculum = require('../models/Curriculum');
const GradingScale = require('../models/GradingScale');
const Staff = require('../models/Schema');

const getSchoolId = (req) => req.user.schoolId;

// 1. Get Stats & Charts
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

// 2. Get Master Exams
exports.getExams = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const exams = await Exam.find({ schoolId }).sort({ date: 1 });
    res.status(200).json(exams);
  } catch (error) {
    res.status(500).json({ message: 'Failed to load exams.' });
  }
};

// 3. Create Master Exam
exports.createExam = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { title, stream, subject, date, maxMarks } = req.body;

    const exam = new Exam({
      schoolId,
      title,
      stream,
      subject,
      date,
      maxMarks: Number(maxMarks) || 100,
      type: 'Master',
      createdBy: req.user._id
    });

    await exam.save();
    res.status(201).json({ message: 'Master exam scheduled.', exam });
  } catch (error) {
    res.status(500).json({ message: 'Failed to create exam.' });
  }
};

// 4. Publish Master Exam
exports.publishMasterExam = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { examId } = req.params;

    const exam = await Exam.findOne({ _id: examId, schoolId });
    if (!exam) return res.status(404).json({ message: 'Exam not found.' });

    if (exam.type !== 'Master') {
      return res.status(403).json({ message: 'Only Master exams can be published by the Academic Admin.' });
    }

    exam.status = 'Published';
    await exam.save();

    res.status(200).json({ message: 'Master exam results published to all students.' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to publish master exam.' });
  }
};

// 5. Get Rankings for a Specific Exam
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

// 6. Curriculum Management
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
      { new: true }
    );

    if (!topic) return res.status(404).json({ message: 'Topic not found.' });
    res.status(200).json({ message: 'Status updated.', topic });
  } catch (error) {
    res.status(500).json({ message: 'Failed to update curriculum.' });
  }
};

// 7. Grading Scale Management
exports.getGradingScale = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    let scale = await GradingScale.findOne({ schoolId, isActive: true });
    
    // Default CBC scale if none exists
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
      { upsert: true, new: true }
    );

    res.status(200).json({ message: 'Grading scale updated successfully.' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to update grading scale.' });
  }
};