const mongoose = require('mongoose');

const fileAssetSchema = new mongoose.Schema({
  // CHANGED: Made optional with default null to prevent validation 500 errors
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', default: null, index: true },
  uploaderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  originalName: { type: String, required: true },
  fileName: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  url: { type: String, required: true },
  context: { 
    type: String, 
    enum: ['MATERIAL', 'ASSIGNMENT_SUBMIT', 'BOOK_COVER', 'PROFILE_PIC', 'OTHER'],
    default: 'OTHER'
  }
}, { timestamps: true });

module.exports = mongoose.model('FileAsset', fileAssetSchema);