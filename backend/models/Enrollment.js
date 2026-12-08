const mongoose = require('mongoose');

const enrollmentSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, unique: true },
  classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
  streamId: { type: mongoose.Schema.Types.ObjectId, ref: 'ClassStream', required: true },

  // NEW: canonical list of Subject._id the student is enrolled in.
  // All admin-side reads/writes and the profile endpoints go through this field.
  enrolledSubjectIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Subject', index: true }],

  // LEGACY: kept so previously-enrolled students still resolve. Read-only fallback.
  enrolledClassSubjectIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ClassSubject' }],

  // Audit trail of cluster picks (unchanged behaviour).
  clusterChoices: [{
    clusterId: { type: mongoose.Schema.Types.ObjectId, ref: 'Cluster' },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject' },
  }],

  status: { type: String, enum: ['pending', 'complete'], default: 'complete' },
}, { timestamps: true });

enrollmentSchema.index({ schoolId: 1, streamId: 1, enrolledSubjectIds: 1 });
enrollmentSchema.index({ schoolId: 1, streamId: 1, enrolledClassSubjectIds: 1 });

module.exports = mongoose.model('Enrollment', enrollmentSchema);