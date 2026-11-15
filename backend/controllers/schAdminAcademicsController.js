const Subject = require('../models/Subject');
const Class = require('../models/Class');
const ClassStream = require('../models/ClassStream');
const ClassSubject = require('../models/ClassSubject');
const Cluster = require('../models/Cluster');
const Enrollment = require('../models/Enrollment');
const Staff = require('../models/Schema');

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