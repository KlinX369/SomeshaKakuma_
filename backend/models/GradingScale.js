const mongoose = require('mongoose');

const gradingScaleSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  name: { type: String, required: true, default: 'Default CBC Scale' },
  ranges: [{
    grade: { type: String, required: true }, // e.g., 'A', 'B', 'EE'
    min: { type: Number, required: true },
    max: { type: Number, required: true },
    points: { type: Number, required: true, default: 0 }
  }],
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

module.exports = mongoose.model('GradingScale', gradingScaleSchema);