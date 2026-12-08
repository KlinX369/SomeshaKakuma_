const mongoose = require('mongoose');

const platformCertificateTemplateSchema = new mongoose.Schema({
  key: { type: String, default: 'default', unique: true },
  titleText: { type: String, default: 'Certificate of Completion', trim: true, maxlength: 160 },
  bodyText: { type: String, default: 'This certifies that {learnerName} has successfully completed {courseTitle}.', trim: true, maxlength: 1000 },
  issuerName: { type: String, default: 'SomeshaKakuma', trim: true, maxlength: 160 },
  logoUrl: { type: String, default: '', maxlength: 2048 },
  primaryColor: { type: String, default: '#174d37', match: /^#[0-9a-fA-F]{6}$/ },
  accentColor: { type: String, default: '#c79a43', match: /^#[0-9a-fA-F]{6}$/ },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
}, { timestamps: true });

module.exports = mongoose.model('PlatformCertificateTemplate', platformCertificateTemplateSchema);
