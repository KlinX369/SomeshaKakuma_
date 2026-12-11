const crypto = require('crypto');
const mongoose = require('mongoose');
const Staff = require('../models/Schema');
const Class = require('../models/Class');
const ClassStream = require('../models/ClassStream');
const FeeStructure = require('../models/FeeStructure');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const PayrollRecord = require('../models/PayrollRecord');
const FinanceSettings = require('../models/FinanceSettings');

const PAYMENT_METHODS = ['Cash', 'M-Pesa', 'Bank Transfer'];
const TERMS = ['Term 1', 'Term 2', 'Term 3'];
const DEFAULT_SETTINGS = {
  receiptPrefix: 'RCP',
  paymentMethods: PAYMENT_METHODS,
  defaultPaymentMethod: 'M-Pesa',
};

const getSchoolId = (req, res) => {
  if (!req.user?.schoolId) {
    res.status(403).json({ message: 'A school account is required for this action.' });
    return null;
  }
  return req.user.schoolId;
};

const isValidObjectId = (value) => (
  typeof value === 'string' && mongoose.Types.ObjectId.isValid(value)
);

const parseDate = (value) => {
  if (typeof value !== 'string' && !(value instanceof Date)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

exports.getFinanceSettings = async (req, res) => {
  const schoolId = getSchoolId(req, res);
  if (!schoolId) return;

  try {
    const settings = await FinanceSettings.findOne({ schoolId }).lean();
    return res.json(settings || DEFAULT_SETTINGS);
  } catch (error) {
    console.error('[financeModulesController.getFinanceSettings]', error);
    return res.status(500).json({ message: 'Failed to load finance settings.' });
  }
};

exports.updateFinanceSettings = async (req, res) => {
  const schoolId = getSchoolId(req, res);
  if (!schoolId) return;

  const { receiptPrefix, paymentMethods, defaultPaymentMethod } = req.body || {};
  const normalizedPrefix = typeof receiptPrefix === 'string'
    ? receiptPrefix.trim().toUpperCase()
    : '';
  const normalizedMethods = Array.isArray(paymentMethods)
    ? [...new Set(paymentMethods)]
    : [];

  if (!/^[A-Z0-9]{2,8}$/.test(normalizedPrefix)) {
    return res.status(400).json({ message: 'Receipt prefix must be 2–8 letters or numbers.' });
  }
  if (
    normalizedMethods.length === 0
    || normalizedMethods.some((method) => !PAYMENT_METHODS.includes(method))
    || !PAYMENT_METHODS.includes(defaultPaymentMethod)
    || !normalizedMethods.includes(defaultPaymentMethod)
  ) {
    return res.status(400).json({ message: 'Choose valid payment methods and a default included in that list.' });
  }

  try {
    const settings = await FinanceSettings.findOneAndUpdate(
      { schoolId },
      {
        $set: {
          receiptPrefix: normalizedPrefix,
          paymentMethods: normalizedMethods,
          defaultPaymentMethod,
          updatedBy: req.user._id,
        },
      },
      { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    return res.json(settings);
  } catch (error) {
    console.error('[financeModulesController.updateFinanceSettings]', error);
    return res.status(500).json({ message: 'Failed to save finance settings.' });
  }
};

exports.listPayrollRecords = async (req, res) => {
  const schoolId = getSchoolId(req, res);
  if (!schoolId) return;

  const filter = { schoolId };
  if (typeof req.query.status === 'string') {
    if (!['pending', 'approved', 'paid'].includes(req.query.status)) {
      return res.status(400).json({ message: 'Invalid payroll status filter.' });
    }
    filter.status = req.query.status;
  }
  if (typeof req.query.staffId === 'string') {
    if (!isValidObjectId(req.query.staffId)) {
      return res.status(400).json({ message: 'Invalid staff identifier.' });
    }
    filter.staffId = req.query.staffId;
  }

  try {
    const records = await PayrollRecord.find(filter)
      .populate('staffId', 'name email role')
      .populate('createdBy', 'name')
      .populate('approvedBy', 'name')
      .populate('paidBy', 'name')
      .sort({ periodStart: -1, createdAt: -1 })
      .limit(500)
      .lean();
    return res.json(records);
  } catch (error) {
    console.error('[financeModulesController.listPayrollRecords]', error);
    return res.status(500).json({ message: 'Failed to load payroll records.' });
  }
};

exports.listPayrollStaff = async (req, res) => {
  const schoolId = getSchoolId(req, res);
  if (!schoolId) return;

  try {
    const staff = await Staff.find({ schoolId, role: { $ne: 'student' } })
      .select('_id name email role')
      .sort({ name: 1 })
      .limit(1000)
      .lean();
    return res.json(staff);
  } catch (error) {
    console.error('[financeModulesController.listPayrollStaff]', error);
    return res.status(500).json({ message: 'Failed to load school staff.' });
  }
};

exports.createPayrollRecord = async (req, res) => {
  const schoolId = getSchoolId(req, res);
  if (!schoolId) return;

  const body = req.body || {};
  const periodStart = parseDate(body.periodStart);
  const periodEnd = parseDate(body.periodEnd);
  const amount = body.amount;
  const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

  if (!isValidObjectId(body.staffId)) {
    return res.status(400).json({ message: 'Select a valid staff member.' });
  }
  if (!periodStart || !periodEnd || periodStart > periodEnd) {
    return res.status(400).json({ message: 'Enter a valid payroll period.' });
  }
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > 1000000000) {
    return res.status(400).json({ message: 'Payroll amount must be a positive number.' });
  }
  if (notes.length > 500) {
    return res.status(400).json({ message: 'Payroll notes must be 500 characters or fewer.' });
  }

  try {
    const staff = await Staff.findOne({
      _id: body.staffId,
      schoolId,
      role: { $ne: 'student' },
    }).select('_id');
    if (!staff) {
      return res.status(404).json({ message: 'Staff member was not found in this school.' });
    }

    const record = await PayrollRecord.create({
      schoolId,
      staffId: staff._id,
      periodStart,
      periodEnd,
      amount,
      notes,
      createdBy: req.user._id,
    });
    return res.status(201).json(record);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'A payroll record already exists for this staff member and period.' });
    }
    console.error('[financeModulesController.createPayrollRecord]', error);
    return res.status(500).json({ message: 'Failed to create payroll record.' });
  }
};

exports.updatePayrollStatus = async (req, res) => {
  const schoolId = getSchoolId(req, res);
  if (!schoolId) return;

  const { id } = req.params;
  const { status } = req.body || {};
  if (!isValidObjectId(id) || !['approved', 'paid'].includes(status)) {
    return res.status(400).json({ message: 'Invalid payroll status update.' });
  }

  try {
    const now = new Date();
    const expectedStatus = status === 'approved' ? 'pending' : 'approved';
    const fields = status === 'approved'
      ? { status, approvedBy: req.user._id, approvedAt: now }
      : { status, paidBy: req.user._id, paidAt: now };
    const record = await PayrollRecord.findOneAndUpdate(
      { _id: id, schoolId, status: expectedStatus },
      { $set: fields },
      { returnDocument: 'after', runValidators: true }
    );
    if (!record) {
      const exists = await PayrollRecord.exists({ _id: id, schoolId });
      if (!exists) return res.status(404).json({ message: 'Payroll record was not found.' });
      return res.status(409).json({ message: 'Payroll records must be approved before they can be marked paid.' });
    }
    return res.json(record);
  } catch (error) {
    console.error('[financeModulesController.updatePayrollStatus]', error);
    return res.status(500).json({ message: 'Failed to update payroll status.' });
  }
};

exports.generateInvoices = async (req, res) => {
  const schoolId = getSchoolId(req, res);
  if (!schoolId) return;

  const body = req.body || {};
  const { classId, streamId, term } = body;
  const academicYear = typeof body.academicYear === 'string' ? body.academicYear.trim() : '';
  if (
    !isValidObjectId(classId)
    || (streamId !== undefined && streamId !== null && streamId !== '' && !isValidObjectId(streamId))
    || !/^[A-Za-z0-9][A-Za-z0-9 /_-]{0,19}$/.test(academicYear)
    || !TERMS.includes(term)
  ) {
    return res.status(400).json({ message: 'Choose a valid class, academic year, and term.' });
  }

  try {
    const schoolClass = await Class.findOne({ _id: classId, schoolId }).select('_id');
    if (!schoolClass) return res.status(404).json({ message: 'Class was not found in this school.' });

    const normalizedStreamId = streamId || null;
    if (normalizedStreamId) {
      const stream = await ClassStream.findOne({
        _id: normalizedStreamId,
        classId,
        schoolId,
      }).select('_id');
      if (!stream) return res.status(404).json({ message: 'Stream was not found in this class.' });
    }

    const [students, feeStructures] = await Promise.all([
      Staff.find({
        schoolId,
        role: 'student',
        classId,
        ...(normalizedStreamId ? { streamId: normalizedStreamId } : {}),
      }).select('_id streamId studentId').lean(),
      FeeStructure.find({
        schoolId,
        classId,
        academicYear,
        term,
        isActive: true,
        activatedAt: { $lte: new Date() },
      }).lean(),
    ]);

    if (feeStructures.length === 0) {
      return res.status(422).json({ message: 'No active fee structures exist for the selected class, year, and term.' });
    }

    let created = 0;
    let existing = 0;
    let withoutFees = 0;
    const invoiceOperations = [];

    for (const student of students) {
      const applicableStructures = feeStructures.filter((structure) => (
        !structure.streamId
        || String(structure.streamId) === String(student.streamId || '')
      ));
      const lineItems = applicableStructures.flatMap((structure) => (
        (structure.lineItems || []).map((item) => ({
          category: item.category,
          label: item.label,
          amount: Number(item.amount),
        }))
      ));
      const totalAmount = lineItems.reduce((sum, item) => sum + item.amount, 0);

      if (lineItems.length === 0 || totalAmount <= 0) {
        withoutFees += 1;
        continue;
      }

      invoiceOperations.push({
        filter: { schoolId, studentId: student._id, academicYear, term },
        update: {
          $setOnInsert: {
            schoolId,
            invoiceNo: `INV-${crypto.randomBytes(10).toString('hex').toUpperCase()}`,
            studentId: student._id,
            classId,
            streamId: student.streamId || null,
            academicYear,
            term,
            lineItems,
            totalAmount,
            createdBy: req.user._id,
          },
        },
      });
    }

    const writeBatchSize = 25;
    for (let offset = 0; offset < invoiceOperations.length; offset += writeBatchSize) {
      const batch = invoiceOperations.slice(offset, offset + writeBatchSize);
      const outcomes = await Promise.all(batch.map(async ({ filter, update }) => {
        try {
          const result = await Invoice.updateOne(
            filter,
            update,
            { upsert: true, runValidators: true }
          );
          return result.upsertedCount > 0;
        } catch (error) {
          if (error.code === 11000) return false;
          throw error;
        }
      }));
      const createdInBatch = outcomes.filter(Boolean).length;
      created += createdInBatch;
      existing += outcomes.length - createdInBatch;
    }

    return res.status(201).json({
      created,
      existing,
      withoutFees,
      totalStudents: students.length,
      message: `Generated ${created} invoice${created === 1 ? '' : 's'}.`,
    });
  } catch (error) {
    console.error('[financeModulesController.generateInvoices]', error);
    return res.status(500).json({ message: 'Failed to generate invoices.' });
  }
};

exports.getInvoiceOptions = async (req, res) => {
  const schoolId = getSchoolId(req, res);
  if (!schoolId) return;

  try {
    const [classes, streams, academicYears] = await Promise.all([
      Class.find({ schoolId }).select('_id name').sort({ name: 1 }).lean(),
      ClassStream.find({ schoolId }).select('_id name classId').sort({ name: 1 }).lean(),
      FeeStructure.distinct('academicYear', { schoolId, isActive: true }),
    ]);
    return res.json({ classes, streams, academicYears: academicYears.sort().reverse() });
  } catch (error) {
    console.error('[financeModulesController.getInvoiceOptions]', error);
    return res.status(500).json({ message: 'Failed to load invoice options.' });
  }
};

exports.listInvoices = async (req, res) => {
  const schoolId = getSchoolId(req, res);
  if (!schoolId) return;

  const filter = { schoolId };
  if (typeof req.query.academicYear === 'string' && req.query.academicYear.trim()) {
    const academicYear = req.query.academicYear.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9 /_-]{0,19}$/.test(academicYear)) {
      return res.status(400).json({ message: 'Invalid academic year filter.' });
    }
    filter.academicYear = academicYear;
  }
  if (typeof req.query.term === 'string' && req.query.term.trim()) {
    const term = req.query.term.trim();
    if (!TERMS.includes(term)) {
      return res.status(400).json({ message: 'Invalid term filter.' });
    }
    filter.term = term;
  }
  for (const field of ['classId', 'streamId']) {
    if (typeof req.query[field] === 'string' && req.query[field]) {
      if (!isValidObjectId(req.query[field])) {
        return res.status(400).json({ message: `Invalid ${field} filter.` });
      }
      filter[field] = req.query[field];
    }
  }

  try {
    const invoices = await Invoice.find(filter)
      .populate('studentId', 'name studentId')
      .populate('classId', 'name')
      .populate('streamId', 'name')
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();
    if (invoices.length === 0) return res.json([]);

    const studentIds = invoices.map((invoice) => invoice.studentId?._id).filter(Boolean);
    const payments = await Payment.find({
      schoolId,
      studentId: { $in: studentIds },
      status: 'success',
      'feeSnapshot.academicYear': { $in: [...new Set(invoices.map((invoice) => invoice.academicYear))] },
      'feeSnapshot.term': { $in: [...new Set(invoices.map((invoice) => invoice.term))] },
    }).select('studentId amount feeSnapshot.academicYear feeSnapshot.term').lean();

    const paidByInvoiceKey = new Map();
    for (const payment of payments) {
      const key = `${payment.studentId}:${payment.feeSnapshot.academicYear}:${payment.feeSnapshot.term}`;
      paidByInvoiceKey.set(key, (paidByInvoiceKey.get(key) || 0) + Number(payment.amount || 0));
    }

    return res.json(invoices.map((invoice) => {
      const studentId = invoice.studentId?._id;
      const key = `${studentId}:${invoice.academicYear}:${invoice.term}`;
      const paidAmount = paidByInvoiceKey.get(key) || 0;
      const balance = Math.max(0, invoice.totalAmount - paidAmount);
      return {
        ...invoice,
        paidAmount,
        balance,
        status: balance === 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid',
      };
    }));
  } catch (error) {
    console.error('[financeModulesController.listInvoices]', error);
    return res.status(500).json({ message: 'Failed to load invoices.' });
  }
};

