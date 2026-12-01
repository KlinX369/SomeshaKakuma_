const mongoose = require('mongoose');

const reportTemplateSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, unique: true },
  branding: {
    logoUrl: { type: String, default: '' },
    stampUrl: { type: String, default: '' },
    stampPosition: { type: String, default: 'Bottom centre' },
    stampSize: { type: Number, default: 82 },
    bandColour: { type: String, default: '#7e57c2' }, 
    accentColour: { type: String, default: '#1b5e20' }, 
    showStudentPhoto: { type: Boolean, default: true },
    showPerformanceCharts: { type: Boolean, default: true },
    showQrVerification: { type: Boolean, default: true },
    stampElectronically: { type: Boolean, default: true },
  },
  header: {
    documentTitle: { type: String, default: 'Academic Report Form' },
    phone: { type: String, default: '' },
    email: { type: String, default: '' },
    addressLine: { type: String, default: '' },
    motto: { type: String, default: 'Win. Just win and win.' },
    closingDate: { type: Date, default: null },
    openingDate: { type: Date, default: null },
  },
  remarks: {
    principalName: { type: String, default: '' },
    classTeacherName: { type: String, default: '' },
    principalRemark: { type: String, default: '' },
    classTeacherRemark: { type: String, default: '' },
  },
  reportCardTemplates: { type: [mongoose.Schema.Types.Mixed], default: [] },
  activeReportCardTemplateId: { type: String, default: '' },
  idCardTemplates: { type: [mongoose.Schema.Types.Mixed], default: [] },
  activeIdCardTemplateId: { type: String, default: '' },
}, { timestamps: true });

module.exports = mongoose.model('ReportTemplate', reportTemplateSchema);