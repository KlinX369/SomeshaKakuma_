const mongoose = require('mongoose');

const clusterSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true, index: true },
  name: { type: String, required: true, trim: true }, // e.g., Humanities
  minSelections: { type: Number, default: 1 },
  maxSelections: { type: Number, default: 1 },
  // Now stores Subject IDs, NOT ClassSubject IDs
  subjectIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Subject' }],
}, { timestamps: true });

module.exports = mongoose.model('Cluster', clusterSchema);