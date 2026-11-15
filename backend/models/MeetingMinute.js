const mongoose = require('mongoose');

const meetingMinuteSchema = new mongoose.Schema({
  title: { type: String, required: true },
  date: { type: Date, required: true },
  content: { type: String, required: true },
  actionItems: [{ task: String, assignedTo: String, deadline: Date }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
}, { timestamps: true });

module.exports = mongoose.model('MeetingMinute', meetingMinuteSchema);