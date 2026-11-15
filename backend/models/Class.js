const mongoose = require('mongoose');

const classSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  name: { type: String, required: true, trim: true }, // e.g., Form 2
}, { timestamps: true });

classSchema.index({ schoolId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Class', classSchema);