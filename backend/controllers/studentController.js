const Class = require('../models/Class');
const ClassStream = require('../models/ClassStream');
const ClassSubject = require('../models/ClassSubject');
const Cluster = require('../models/Cluster');
const Enrollment = require('../models/Enrollment');
const Staff = require('../models/Schema');

exports.getEnrollmentSetup = async (req, res) => {
  try {
    const student = await Staff.findById(req.user._id)
      .populate('classId', 'name')
      .populate('streamId', 'name');
    
    if (!student || !student.classId || !student.streamId) {
      return res.status(400).json({ message: 'You are not assigned to a class/stream. Contact admin.' });
    }

    // All class subjects for the student's SPECIFIC stream
    const classSubjects = await ClassSubject.find({
      schoolId: req.user.schoolId,
      classStreamId: student.streamId._id
    }).populate('subjectId', 'name');

    const mandatory = classSubjects.filter(cs => cs.isMandatory);

    // All clusters for the student's CLASS (class-level, not stream)
    const clusters = await Cluster.find({
      schoolId: req.user.schoolId,
      classId: student.classId._id
    }).populate('subjectIds', 'name');

    // For each cluster, filter subjects to only those actually offered in this student's stream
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
    }).filter(c => c.subjects.length > 0); // Hide clusters with 0 available subjects in this stream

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

exports.submitEnrollment = async (req, res) => {
  try {
    const studentId = req.user._id;
    const { choices } = req.body; // [{ clusterId, classSubjectId }]

    const student = await Staff.findById(studentId);
    if (!student.classId || !student.streamId) {
      return res.status(400).json({ message: 'No class/stream assigned.' });
    }

    // 1. Validate against clusters
    const clusters = await Cluster.find({ classId: student.classId });
    for (const cluster of clusters) {
      const clusterChoices = choices.filter(c => c.clusterId === cluster._id.toString());
      if (clusterChoices.length < cluster.minSelections || clusterChoices.length > cluster.maxSelections) {
        return res.status(400).json({ message: `Invalid selection for cluster: ${cluster.name}` });
      }
    }

    // 2. Collect mandatory ClassSubject IDs
    const mandatory = await ClassSubject.find({ 
      classStreamId: student.streamId, 
      isMandatory: true 
    });
    const enrolledIds = mandatory.map(m => m._id);
    const clusterChoicesToSave = [];

    // 3. Validate & append optional choices
    for (const c of choices) {
      const cs = await ClassSubject.findOne({
        _id: c.classSubjectId,
        schoolId: req.user.schoolId,
        classStreamId: student.streamId  // SECURITY: Must be from their stream
      });
      if (!cs) {
        return res.status(403).json({ message: 'Selected subject is not offered in your stream.' });
      }
      enrolledIds.push(cs._id);
      clusterChoicesToSave.push({ clusterId: c.clusterId, subjectId: cs.subjectId });
    }

    // 4. Save enrollment
    await Enrollment.findOneAndUpdate(
      { studentId },
      { 
        schoolId: student.schoolId, 
        classId: student.classId,
        streamId: student.streamId,
        enrolledClassSubjectIds: enrolledIds, 
        clusterChoices: clusterChoicesToSave,
        status: 'complete' 
      },
      { upsert: true, new: true }
    );

    // 5. Mark student as enrolled
    student.hasCompletedEnrollment = true;
    await student.save();

    res.status(200).json({ message: 'Enrollment successful!' });
  } catch (error) {
    console.error('[SUBMIT ENROLLMENT ERROR]', error);
    res.status(500).json({ message: 'Failed to submit enrollment.' });
  }
};