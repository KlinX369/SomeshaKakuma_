const mongoose = require('mongoose');

const bookSchema = new mongoose.Schema({
  // NEW: tenant isolation
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },

  // Existing fields (preserved)
  title: { type: String, required: true, trim: true, maxlength: 300 },
  author: { type: String, default: 'Unknown', trim: true, maxlength: 200 },
  isbn: { type: String, default: '', trim: true, maxlength: 30 },
  category: { type: String, default: 'General', trim: true, maxlength: 60 },
  totalCopies: { type: Number, default: 1, min: 0 },
  availableCopies: { type: Number, default: 1, min: 0 },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff' },

  // NEW: catalog metadata
  description: { type: String, default: '', maxlength: 2000 },
  publisher: { type: String, default: '', trim: true, maxlength: 200 },
  publishedYear: { type: Number, default: null },
  language: { type: String, default: 'English', trim: true, maxlength: 60 },
  coverUrl: { type: String, default: '', maxlength: 2048 },
  shelfLocation: { type: String, default: '', trim: true, maxlength: 60 },
  barcode: { type: String, default: '', trim: true, maxlength: 100, index: true },
  tags: [{ type: String, trim: true, maxlength: 40 }],

  // NEW: digital library support
  isDigital: { type: Boolean, default: false, index: true },
  digitalFileUrl: { type: String, default: '', maxlength: 2048 },
  digitalFileType: { type: String, default: '', maxlength: 60 },
  digitalFileSize: { type: Number, default: 0 },

  // NEW: soft delete
  isActive: { type: Boolean, default: true, index: true },
}, { timestamps: true });

bookSchema.index({ schoolId: 1, title: 1 });
bookSchema.index({ schoolId: 1, category: 1 });

module.exports = mongoose.model('Book', bookSchema);