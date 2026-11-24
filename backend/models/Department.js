const mongoose = require('mongoose');

const departmentSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, default: '', trim: true, maxlength: 500 },
}, { timestamps: true });

departmentSchema.index({ schoolId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Department', departmentSchema);