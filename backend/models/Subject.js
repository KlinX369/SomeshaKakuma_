const mongoose = require('mongoose');

const subjectSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, trim: true },
  isCompulsory: { type: Boolean, default: false, index: true },   // ← ADD THIS LINE
}, { timestamps: true });

subjectSchema.index({ schoolId: 1, name: 1 }, { unique: true });
subjectSchema.index({ schoolId: 1, isCompulsory: 1 });            // ← ADD THIS LINE

module.exports = mongoose.model('Subject', subjectSchema);