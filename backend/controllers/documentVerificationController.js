const crypto = require('crypto');
const School = require('../models/School');
const VerifiedDocument = require('../models/VerifiedDocument');
const Invoice = require('../models/Invoice');
const {
  HASH_PATTERN,
  issueVerifiedDocument,
  verifySignature,
  sanitizeSnapshot,
} = require('../services/documentVerificationService');

const reportableDocTypes = new Set(['certificate', 'official_letter', 'other']);

exports.issue = async (req, res) => {
  try {
    const { documentType, title, data } = req.body || {};
    if (!reportableDocTypes.has(documentType)) {
      return res.status(400).json({ message: 'Choose certificate, official letter, or other document.' });
    }
    const cleanTitle = String(title || '').trim().slice(0, 200);
    if (!cleanTitle || !data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({ message: 'A document title and data are required.' });
    }
    if (!req.user.schoolId) return res.status(403).json({ message: 'Your account is not assigned to a school.' });
    const school = await School.findById(req.user.schoolId).select('name code address phone logo').lean();
    if (!school) return res.status(404).json({ message: 'School not found.' });
    const issued = await issueVerifiedDocument({
      schoolId: req.user.schoolId,
      issuerId: req.user._id,
      documentType,
      snapshot: {
        title: cleanTitle,
        school: {
          name: school.name || '',
          code: school.code || '',
          address: school.address || '',
          phone: school.phone || '',
          logo: school.logo || '',
        },
        data: sanitizeSnapshot(data),
      },
    });
    return res.status(201).json({
      id: issued.document._id,
      verificationCode: issued.verificationCode,
      verificationUrl: issued.verificationUrl,
      issuedAt: issued.document.issuedAt,
    });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    console.error('[DOCUMENT ISSUE ERROR]', error.message);
    return res.status(400).json({ message: error.message || 'Unable to issue a verified document.' });
  }
};

exports.issueInvoice = async (req, res) => {
  try {
    if (!req.user.schoolId) return res.status(403).json({ message: 'Your account is not assigned to a school.' });
    const invoice = await Invoice.findOne({ _id: req.params.invoiceId, schoolId: req.user.schoolId })
      .populate('studentId', 'name studentId')
      .populate('classId', 'name')
      .populate('streamId', 'name')
      .lean();
    if (!invoice) return res.status(404).json({ message: 'Invoice not found in this school.' });
    const school = await School.findById(req.user.schoolId).select('name code address phone logo').lean();
    if (!school) return res.status(404).json({ message: 'School not found.' });
    const issued = await issueVerifiedDocument({
      schoolId: req.user.schoolId,
      issuerId: req.user._id,
      documentType: 'invoice',
      snapshot: {
        title: `Fee invoice ${invoice.invoiceNo}`,
        school: {
          name: school.name || '',
          code: school.code || '',
          address: school.address || '',
          phone: school.phone || '',
          logo: school.logo || '',
        },
        data: {
          invoiceNumber: invoice.invoiceNo,
          student: invoice.studentId?.name || '',
          admissionNumber: invoice.studentId?.studentId || '',
          class: invoice.classId?.name || '',
          stream: invoice.streamId?.name || '',
          academicYear: invoice.academicYear,
          term: invoice.term,
          lineItems: invoice.lineItems || [],
          totalAmount: invoice.totalAmount,
        },
      },
    });
    return res.status(201).json({
      id: issued.document._id,
      verificationCode: issued.verificationCode,
      verificationUrl: issued.verificationUrl,
      issuedAt: issued.document.issuedAt,
    });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    console.error('[INVOICE DOCUMENT ISSUE ERROR]', error.message);
    return res.status(500).json({ message: 'Unable to issue invoice verification.' });
  }
};

exports.verify = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const code = String(req.params.code || '').toUpperCase();
  if (!HASH_PATTERN.test(code)) {
    return res.status(404).json({ status: 'not_found', message: 'No matching document was found.' });
  }
  try {
    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    const document = await VerifiedDocument.findOne({ verificationCodeHash: codeHash })
      .select('+verificationCodeHash +signature')
      .lean();
    if (!document) return res.status(404).json({ status: 'not_found', message: 'No matching document was found.' });
    if (!verifySignature(document)) {
      console.error('[DOCUMENT VERIFICATION SIGNATURE MISMATCH]', String(document._id));
      return res.status(500).json({ status: 'unavailable', message: 'Document authenticity could not be confirmed.' });
    }
    if (document.status !== 'active') {
      return res.status(410).json({
        status: 'revoked',
        message: 'This document has been revoked by its issuing institution.',
        schoolName: document.snapshot?.school?.name || '',
      });
    }
    return res.status(200).json({
      status: 'verified',
      document: {
        type: document.documentType,
        issuedAt: document.issuedAt,
        snapshot: document.snapshot,
      },
      verificationCode: code,
      verificationUrl: `${String(process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '')}/?verify=${code}`,
    });
  } catch (error) {
    console.error('[DOCUMENT VERIFICATION ERROR]', error.message);
    return res.status(500).json({ status: 'unavailable', message: 'Verification is temporarily unavailable.' });
  }
};

exports.listIssued = async (req, res) => {
  try {
    if (!req.user.schoolId) return res.status(403).json({ message: 'Your account is not assigned to a school.' });
    const documents = await VerifiedDocument.find({ schoolId: req.user.schoolId })
      .select('documentType snapshot.title status issuedAt revokedAt revocationReason')
      .sort({ issuedAt: -1 })
      .limit(100)
      .lean();
    return res.json({ documents });
  } catch (error) {
    console.error('[DOCUMENT LIST ERROR]', error.message);
    return res.status(500).json({ message: 'Unable to load issued documents.' });
  }
};

exports.revoke = async (req, res) => {
  try {
    if (!req.user.schoolId) return res.status(403).json({ message: 'Your account is not assigned to a school.' });
    const reason = String(req.body?.reason || '').trim().slice(0, 500);
    if (reason.length < 10) return res.status(400).json({ message: 'Provide a revocation reason of at least 10 characters.' });
    const document = await VerifiedDocument.findOneAndUpdate({
      _id: req.params.id,
      schoolId: req.user.schoolId,
      status: 'active',
    }, {
      $set: {
        status: 'revoked',
        revokedAt: new Date(),
        revokedBy: req.user._id,
        revocationReason: reason,
      },
    }, { returnDocument: 'after' }).select('documentType status revokedAt');
    if (!document) return res.status(404).json({ message: 'Active document not found.' });
    return res.json({ document, message: 'Verification access has been revoked.' });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to revoke document verification.' });
  }
};
