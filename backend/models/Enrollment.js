const mongoose = require('mongoose');

const enrollmentSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, unique: true },
  classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
  streamId: { type: mongoose.Schema.Types.ObjectId, ref: 'ClassStream', required: true },
  enrolledClassSubjectIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ClassSubject' }],
  // Stores the exact choice for auditing
  clusterChoices: [{
    clusterId: { type: mongoose.Schema.Types.ObjectId, ref: 'Cluster' },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject' }
  }],
  status: { type: String, enum: ['pending', 'complete'], default: 'complete' }
}, { timestamps: true });

module.exports = mongoose.model('Enrollment', enrollmentSchema);