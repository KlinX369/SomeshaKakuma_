const mongoose = require('mongoose');
const FeeStructure = require('../models/FeeStructure');
const Payment = require('../models/Payment');
const Transaction = require('../models/Transaction');
const Staff = require('../models/Schema');
const Class = require('../models/Class');
const ClassStream = require('../models/ClassStream');
const School = require('../models/School');
const { sendSecurityEmail } = require('../utils/sendEmail');
const { sendSMS } = require('../utils/sendSMS');
const { issueVerifiedDocument } = require('../services/documentVerificationService');

const getSchoolId = (req) => {
  const sid = req.user?.schoolId;
  if (!sid) {
    const err = new Error('No school assigned to this admin.');
    err.statusCode = 403;
    throw err;
  }
  return sid;
};

const handleErr = (res, err, fallback, tag) => {
  const status = err?.statusCode || 500;
  if (status >= 500) console.error(tag, err);
  return res.status(status).json({ message: err?.statusCode ? err.message : (fallback || 'Request failed.') });
};

// ── helpers ────────────────────────────────────────────────
const inferCurrentTerm = () => {
  const m = new Date().getMonth(); // 0..11
  if (m <= 3) return 'Term 1';    // Jan–Apr
  if (m <= 7) return 'Term 2';    // May–Aug
  return 'Term 3';                 // Sep–Dec
};
const currentYear = () => String(new Date().getFullYear());

/** Return applicable active FeeStructure list for one student. */
const loadApplicableStructures = async (schoolId, classId, streamId) => {
  if (!classId) return [];
  const structures = await FeeStructure.find({
    schoolId, classId, isActive: true, activatedAt: { $lte: new Date() },
  }).lean();
  const sid = streamId ? String(streamId) : '';
  return structures.filter(s => !s.streamId || String(s.streamId) === sid);
};

/** Sum of annual expected for a student, plus breakdown. */
const computeStudentExpected = (structures) => {
  let total = 0;
  const breakdown = { schoolFees: 0, remedials: 0, other: 0 };
  const byTerm = {};
  structures.forEach(f => {
    total += f.totalAmount || 0;
    byTerm[f.term] = f;
    (f.lineItems || []).forEach(item => {
      if (item.category === 'school-fee') breakdown.schoolFees += item.amount;
      else if (item.category === 'remedial') breakdown.remedials += item.amount;
      else breakdown.other += item.amount;
    });
  });
  return { total, breakdown, byTerm };
};

const successfulPaymentsForStudents = async (schoolId, studentIds) => {
  if (!studentIds.length) return [];
  return Payment.find({
    schoolId,
    studentId: { $in: studentIds },
    status: 'success',
  }).sort({ paidAt: 1 }).lean();
};

// ── FEE STRUCTURES ─────────────────────────────────────────
exports.listFeeStructures = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { academicYear, term, classId } = req.query;
    const q = { schoolId, isActive: true };
    if (academicYear) q.academicYear = academicYear;
    if (term) q.term = term;
    if (classId) q.classId = classId;
    const structures = await FeeStructure.find(q)
      .populate('classId', 'name')
      .populate('streamId', 'name')
      .sort({ academicYear: -1, term: 1 });
    res.status(200).json(structures);
  } catch (err) { handleErr(res, err, 'Failed to load fee structures.', '[FIN LIST STRUCTURES]'); }
};

exports.upsertFeeStructure = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const {
      academicYear, term, classId, streamId = null, lineItems,
    } = req.body || {};

    if (!academicYear || !term || !classId || !Array.isArray(lineItems) || lineItems.length === 0) {
      return res.status(400).json({ message: 'academicYear, term, classId and lineItems are required.' });
    }
    if (!['Term 1','Term 2','Term 3'].includes(term)) {
      return res.status(400).json({ message: 'term must be Term 1, 2, or 3.' });
    }

    const parentClass = await Class.findOne({ _id: classId, schoolId });
    if (!parentClass) return res.status(404).json({ message: 'Class not found in your school.' });

    if (streamId) {
      const stream = await ClassStream.findOne({ _id: streamId, classId, schoolId });
      if (!stream) return res.status(404).json({ message: 'Stream not found in this class.' });
    }

    const cleanItems = lineItems.map(i => ({
      category: ['school-fee','remedial','other'].includes(i.category) ? i.category : 'other',
      label: String(i.label || '').trim().slice(0, 120),
      amount: Math.max(0, Number(i.amount) || 0),
      mandatory: i.mandatory !== false,
    })).filter(i => i.label && i.amount >= 0);

    if (cleanItems.length === 0) {
      return res.status(400).json({ message: 'At least one valid line item is required.' });
    }

    // Deactivate any prior active structure on the same slot, then insert fresh
    await FeeStructure.updateMany(
      { schoolId, academicYear, term, classId, streamId: streamId || null, isActive: true },
      { $set: { isActive: false } }
    );

    const structure = new FeeStructure({
      schoolId, academicYear, term, classId, streamId: streamId || null,
      lineItems: cleanItems,
      isActive: true,
      activatedAt: new Date(),
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });
    await structure.save();
    await structure.populate('classId', 'name');
    await structure.populate('streamId', 'name');

    res.status(201).json(structure);
  } catch (err) { handleErr(res, err, 'Failed to save fee structure.', '[FIN UPSERT STRUCTURE]'); }
};

exports.updateFeeStructure = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const structure = await FeeStructure.findOne({ _id: req.params.id, schoolId, isActive: true });
    if (!structure) return res.status(404).json({ message: 'Fee structure not found.' });

    const { lineItems, academicYear, term } = req.body || {};
    if (Array.isArray(lineItems)) {
      structure.lineItems = lineItems.map(i => ({
        category: ['school-fee','remedial','other'].includes(i.category) ? i.category : 'other',
        label: String(i.label || '').trim().slice(0, 120),
        amount: Math.max(0, Number(i.amount) || 0),
        mandatory: i.mandatory !== false,
      })).filter(i => i.label);
    }
    if (academicYear) structure.academicYear = academicYear;
    if (term && ['Term 1','Term 2','Term 3'].includes(term)) structure.term = term;
    structure.updatedBy = req.user._id;

    await structure.save(); // pre-save recomputes totalAmount
    res.status(200).json(structure);
  } catch (err) { handleErr(res, err, 'Failed to update fee structure.', '[FIN UPDATE STRUCTURE]'); }
};

exports.deleteFeeStructure = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const s = await FeeStructure.findOneAndUpdate(
      { _id: req.params.id, schoolId, isActive: true },
      { $set: { isActive: false, updatedBy: req.user._id } },
      { returnDocument: 'after' }
    );
    if (!s) return res.status(404).json({ message: 'Fee structure not found.' });
    res.status(200).json({ message: 'Fee structure deactivated.' });
  } catch (err) { handleErr(res, err, 'Failed to delete fee structure.', '[FIN DELETE STRUCTURE]'); }
};

// ── OVERVIEW ───────────────────────────────────────────────
exports.getOverview = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const academicYear = String(req.query.academicYear || currentYear());

    const students = await Staff.find({ schoolId, role: 'student', isActive: true })
      .select('_id name classId streamId').lean();

    const structures = await FeeStructure.find({ schoolId, academicYear, isActive: true }).lean();

    // Per student: expected + collected
    const studentIds = students.map(s => s._id);
    const payments = await successfulPaymentsForStudents(schoolId, studentIds);

    const collectedByStudent = new Map();
    payments.forEach(p => {
      const k = String(p.studentId);
      collectedByStudent.set(k, (collectedByStudent.get(k) || 0) + p.amount);
    });

    let totalExpected = 0, totalCollected = 0;
    const perClassMap = new Map(); // classId → { classId, expected, collected, students, fullyPaid, partial, unpaid }
    const classNameMap = new Map();

    // Class names
    const classes = await Class.find({ schoolId }).select('name').lean();
    classes.forEach(c => classNameMap.set(String(c._id), c.name));

    for (const s of students) {
      if (!s.classId) continue;
      const applicable = structures.filter(f =>
        String(f.classId) === String(s.classId) &&
        (!f.streamId || String(f.streamId) === String(s.streamId || ''))
      );
      const { total: expected } = computeStudentExpected(applicable);
      const collected = collectedByStudent.get(String(s._id)) || 0;
      totalExpected += expected;
      totalCollected += collected;

      const ck = String(s.classId);
      if (!perClassMap.has(ck)) {
        perClassMap.set(ck, {
          classId: s.classId,
          className: classNameMap.get(ck) || '—',
          expected: 0, collected: 0, students: 0,
          fullyPaid: 0, partial: 0, unpaid: 0,
        });
      }
      const bucket = perClassMap.get(ck);
      bucket.expected += expected;
      bucket.collected += collected;
      bucket.students += 1;
      if (expected === 0) bucket.unpaid += 1;
      else if (collected >= expected) bucket.fullyPaid += 1;
      else if (collected > 0) bucket.partial += 1;
      else bucket.unpaid += 1;
    }

    const perClass = Array.from(perClassMap.values())
      .map(b => ({
        ...b,
        outstanding: Math.max(0, b.expected - b.collected),
        rate: b.expected > 0 ? Math.round((b.collected / b.expected) * 100) : 0,
      }))
      .sort((a, b) => b.rate - a.rate);

    // Monthly trend — last 6 months from successful payments
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const monthly = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(); d.setMonth(d.getMonth() - i);
      const mn = d.getMonth();
      const label = months[mn];
      const income = payments
        .filter(p => p.paidAt && new Date(p.paidAt).getMonth() === mn && new Date(p.paidAt).getFullYear() === d.getFullYear())
        .reduce((s, p) => s + p.amount, 0);
      monthly.push({ name: label, Income: income });
    }

    res.status(200).json({
      kpis: {
        expected: totalExpected,
        collected: totalCollected,
        outstanding: Math.max(0, totalExpected - totalCollected),
        rate: totalExpected > 0 ? Math.round((totalCollected / totalExpected) * 100) : 0,
        studentCount: students.length,
      },
      perClass,
      monthly,
      academicYear,
    });
  } catch (err) { handleErr(res, err, 'Failed to load overview.', '[FIN OVERVIEW]'); }
};

// ── LEADERBOARD (per-class summary — same payload as overview.perClass) ──
exports.getLeaderboard = async (req, res) => {
  try {
    const overview = await exports.getOverviewInternally?.(req);
    // Reuse getOverview logic by calling handler logic inline (avoids re-fetching school twice)
    return exports.getOverview(req, res);
  } catch (err) { handleErr(res, err, 'Failed to load leaderboard.', '[FIN LEADERBOARD]'); }
};

// ── STUDENTS DRILL-DOWN ────────────────────────────────────
exports.listStudents = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { classId, streamId, status, q, academicYear } = req.query;
    if (!classId) return res.status(400).json({ message: 'classId is required.' });
    const year = String(academicYear || currentYear());

    const query = { schoolId, role: 'student', isActive: true, classId };
    if (streamId) query.streamId = streamId;
    if (q) {
      const rx = new RegExp(String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ name: rx }, { studentId: rx }, { email: rx }];
    }

    const students = await Staff.find(query).select('_id name studentId email classId streamId').lean();
    const structures = await FeeStructure.find({ schoolId, academicYear: year, isActive: true }).lean();

    const payments = await successfulPaymentsForStudents(schoolId, students.map(s => s._id));
    const collectedByStudent = new Map();
    const lastPaidByStudent = new Map();
    payments.forEach(p => {
      const k = String(p.studentId);
      collectedByStudent.set(k, (collectedByStudent.get(k) || 0) + p.amount);
      const prev = lastPaidByStudent.get(k);
      if (!prev || new Date(p.paidAt) > new Date(prev)) lastPaidByStudent.set(k, p.paidAt);
    });

    const rows = students.map(s => {
      const applicable = structures.filter(f =>
        String(f.classId) === String(s.classId) &&
        (!f.streamId || String(f.streamId) === String(s.streamId || ''))
      );
      const { total: expected } = computeStudentExpected(applicable);
      const paid = collectedByStudent.get(String(s._id)) || 0;
      const arrears = Math.max(0, expected - paid);
      const stat = expected === 0 ? 'unpaid' : paid >= expected ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
      return {
        studentId: s._id,
        name: s.name, admissionNumber: s.studentId,
        email: s.email,
        classId: s.classId, streamId: s.streamId,
        expected, paid, arrears, status: stat,
        lastPaymentAt: lastPaidByStudent.get(String(s._id)) || null,
      };
    });

    const filtered = status ? rows.filter(r => r.status === status) : rows;

    res.status(200).json({ academicYear: year, students: filtered });
  } catch (err) { handleErr(res, err, 'Failed to load students.', '[FIN LIST STUDENTS]'); }
};

// ── STUDENT STATEMENT (for arrears receipt) ─────────────────
exports.getStudentStatement = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const year = String(req.query.academicYear || currentYear());
    const student = await Staff.findOne({ _id: req.params.studentId, schoolId, role: 'student' })
      .populate('classId', 'name').populate('streamId', 'name').lean();
    if (!student) return res.status(404).json({ message: 'Student not found.' });

    const structures = await FeeStructure.find({
      schoolId, academicYear: year, isActive: true, classId: student.classId?._id,
    }).lean();
    const applicable = structures.filter(f =>
      !f.streamId || String(f.streamId) === String(student.streamId?._id || '')
    );
    const { total: expected, breakdown, byTerm } = computeStudentExpected(applicable);

    const payments = await Payment.find({
      schoolId, studentId: student._id, status: 'success',
    }).sort({ paidAt: 1 }).lean();

    const paid = payments.reduce((s, p) => s + p.amount, 0);
    const arrears = Math.max(0, expected - paid);

    const school = await School.findById(schoolId).select('name code logo address phone').lean();

    res.status(200).json({
      academicYear: year,
      student: {
        _id: student._id, name: student.name, admissionNumber: student.studentId,
        email: student.email,
        className: student.classId?.name || '', streamName: student.streamId?.name || '',
        guardianName: student.guardianName, guardianPhone: student.guardianPhone,
        guardianEmail: student.guardianEmail,
      },
      school,
      expected, breakdown, byTerm, paid, arrears,
      payments: payments.map(p => ({
        _id: p._id, amount: p.amount, purpose: p.purpose,
        receipt: p.mpesaReceiptNumber || '', paidAt: p.paidAt,
      })),
    });
  } catch (err) { handleErr(res, err, 'Failed to load statement.', '[FIN STATEMENT]'); }
};

// ── SINGLE RECEIPT ─────────────────────────────────────────
exports.getPaymentReceipt = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const payment = await Payment.findOne({ _id: req.params.paymentId, schoolId }).lean();
    if (!payment) return res.status(404).json({ message: 'Payment not found.' });

    const student = await Staff.findById(payment.studentId)
      .populate('classId', 'name').populate('streamId', 'name').lean();
    const school = await School.findById(schoolId).select('name code logo address phone').lean();

    res.status(200).json({
      school,
      student: student ? {
        name: student.name, admissionNumber: student.studentId,
        className: student.classId?.name || '', streamName: student.streamId?.name || '',
      } : null,
      receipt: {
        _id: payment._id,
        amount: payment.amount,
        purpose: payment.purpose,
        mpesaReceipt: payment.mpesaReceiptNumber,
        paidAt: payment.paidAt,
        phone: payment.phone,
        status: payment.status,
      },
    });
  } catch (err) { handleErr(res, err, 'Failed to load receipt.', '[FIN RECEIPT]'); }
};

exports.issuePaymentReceiptVerification = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const payment = await Payment.findOne({
      _id: req.params.paymentId,
      schoolId,
      status: 'success',
    }).lean();
    if (!payment) return res.status(404).json({ message: 'Successful payment not found.' });

    const [student, school] = await Promise.all([
      Staff.findOne({ _id: payment.studentId, schoolId, role: 'student' })
        .populate('classId', 'name')
        .populate('streamId', 'name')
        .lean(),
      School.findById(schoolId).select('name code address phone logo').lean(),
    ]);
    if (!school) return res.status(404).json({ message: 'School not found.' });

    const issued = await issueVerifiedDocument({
      schoolId,
      issuerId: req.user._id,
      documentType: 'receipt',
      snapshot: {
        title: `Payment receipt ${payment.mpesaReceiptNumber || payment._id}`,
        school: {
          name: school.name || '',
          code: school.code || '',
          address: school.address || '',
          phone: school.phone || '',
          logo: school.logo || '',
        },
        data: {
          receiptNumber: payment.mpesaReceiptNumber || String(payment._id),
          student: student?.name || '',
          admissionNumber: student?.studentId || '',
          class: student?.classId?.name || '',
          stream: student?.streamId?.name || '',
          amount: payment.amount,
          purpose: payment.purpose || 'Fees',
          paidAt: payment.paidAt || null,
        },
      },
    });
    return res.status(201).json({
      id: issued.document._id,
      verificationCode: issued.verificationCode,
      verificationUrl: issued.verificationUrl,
      issuedAt: issued.document.issuedAt,
    });
  } catch (err) {
    handleErr(res, err, 'Failed to issue receipt verification.', '[FIN RECEIPT VERIFICATION]');
  }
};

// ── DISPATCH RECEIPT (email + SMS) ─────────────────────────
exports.dispatchArrearsStatement = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { studentId, academicYear } = req.body || {};
    if (!studentId) return res.status(400).json({ message: 'studentId required.' });

    const student = await Staff.findOne({ _id: studentId, schoolId, role: 'student' })
      .populate('classId', 'name').populate('streamId', 'name').lean();
    if (!student) return res.status(404).json({ message: 'Student not found.' });

    const year = String(academicYear || currentYear());
    const structures = await FeeStructure.find({
      schoolId, academicYear: year, isActive: true, classId: student.classId?._id,
    }).lean();
    const applicable = structures.filter(f =>
      !f.streamId || String(f.streamId) === String(student.streamId?._id || '')
    );
    const { total: expected } = computeStudentExpected(applicable);
    const payments = await Payment.find({ schoolId, studentId, status: 'success' }).lean();
    const paid = payments.reduce((s, p) => s + p.amount, 0);
    const arrears = Math.max(0, expected - paid);

    const school = await School.findById(schoolId).select('name').lean();
    const body =
      `Dear ${student.guardianName || 'Guardian'},\n\n` +
      `Fee statement for ${student.name} (${student.classId?.name || ''} ${student.streamId?.name || ''}).\n\n` +
      `Academic year: ${year}\n` +
      `Expected: KES ${expected.toLocaleString()}\n` +
      `Paid: KES ${paid.toLocaleString()}\n` +
      `Arrears: KES ${arrears.toLocaleString()}\n\n` +
      `— ${school?.name || 'SomeshaKakuma'}`;

    const dispatch = [];
    if (student.guardianEmail) {
      dispatch.push(
        sendSecurityEmail(student.guardianEmail, `Fee statement — ${student.name}`, body)
          .then(() => ({ channel: 'guardian-email', ok: true }))
          .catch(() => ({ channel: 'guardian-email', ok: false }))
      );
    }
    if (student.guardianPhone) {
      dispatch.push(
        sendSMS(student.guardianPhone, `Fees ${student.name}: expected ${expected}, paid ${paid}, arrears ${arrears}`)
          .then(r => ({ channel: 'guardian-sms', ...r }))
      );
    }

    const results = await Promise.all(dispatch);
    res.status(200).json({ message: 'Statement dispatched.', dispatch: results });
  } catch (err) { handleErr(res, err, 'Failed to dispatch statement.', '[FIN DISPATCH]'); }
};