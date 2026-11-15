const mongoose = require('mongoose');

const gradingScaleSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  name: { type: String, required: true }, // e.g., "CBC Senior School"
  ranges: [{
    min: { type: Number, required: true },
    max: { type: Number, required: true },
    grade: { type: String, required: true }, // e.g., "EE", "ME", "AE"
    points: { type: Number, required: true } // e.g., 4, 3, 2
  }],
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

module.exports = mongoose.model('GradingScale', gradingScaleSchema);