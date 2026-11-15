const mongoose = require('mongoose');

const announcementSchema = new mongoose.Schema({
  title: { type: String, required: true },
  content: { type: String, required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  targetSchools: [{ type: mongoose.Schema.Types.ObjectId, ref: 'School' }], // Empty array = All schools
}, { timestamps: true });

module.exports = mongoose.model('Announcement', announcementSchema);