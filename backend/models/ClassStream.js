const mongoose = require('mongoose');

const classStreamSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true, index: true },
  name: { type: String, required: true, trim: true }, // e.g., East
}, { timestamps: true });

classStreamSchema.index({ schoolId: 1, classId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('ClassStream', classStreamSchema);