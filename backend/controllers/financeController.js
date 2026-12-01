const crypto = require('crypto');
const mongoose = require('mongoose');
const Transaction = require('../models/Transaction');
const Staff = require('../models/Schema');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const PayrollRecord = require('../models/PayrollRecord');
const FinanceSettings = require('../models/FinanceSettings');

// Helper to ensure school scoping
const getSchoolId = (req) => {
  if (!req.user?.schoolId) {
    const error = new Error('No school assigned to this user.');
    error.statusCode = 403;
    throw error;
  }
  return req.user.schoolId;
};

exports.getFinanceStats = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const [allTx, paidPayroll, invoices] = await Promise.all([
      Transaction.find({ schoolId }),
      PayrollRecord.aggregate([
        { $match: { schoolId, status: 'paid' } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      Invoice.find({ schoolId }).select('studentId academicYear term totalAmount').lean(),
    ]);

    const totalCollected = allTx.filter(t => t.type === 'Fee').reduce((sum, t) => sum + t.amount, 0);
    const invoicePayments = invoices.length
      ? await Payment.find({
        schoolId,
        status: 'success',
        studentId: { $in: [...new Set(invoices.map((invoice) => String(invoice.studentId)))] },
        'feeSnapshot.academicYear': { $in: [...new Set(invoices.map((invoice) => invoice.academicYear))] },
        'feeSnapshot.term': { $in: [...new Set(invoices.map((invoice) => invoice.term))] },
      }).select('studentId amount feeSnapshot.academicYear feeSnapshot.term').lean()
      : [];
    const paidByInvoice = new Map();
    for (const payment of invoicePayments) {
      const key = `${payment.studentId}:${payment.feeSnapshot.academicYear}:${payment.feeSnapshot.term}`;
      paidByInvoice.set(key, (paidByInvoice.get(key) || 0) + Number(payment.amount || 0));
    }
    const outstanding = invoices.reduce((sum, invoice) => {
      const key = `${invoice.studentId}:${invoice.academicYear}:${invoice.term}`;
      return sum + Math.max(0, invoice.totalAmount - (paidByInvoice.get(key) || 0));
    }, 0);
    const totalExpenses = allTx
      .filter(t => t.type === 'Expense' || t.type === 'Payroll')
      .reduce((sum, t) => sum + t.amount, 0)
      + (paidPayroll[0]?.total || 0);
    const netIncome = totalCollected - totalExpenses;

    res.status(200).json({
      totalCollected,
      totalExpenses,
      netIncome,
      outstanding
    });
  } catch (error) {
    console.error('[financeController.getFinanceStats]', error);
    res.status(error.statusCode || 500).json({ message: 'Failed to fetch finance stats.' });
  }
};

exports.getTransactions = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const transactions = await Transaction.find({ schoolId })
      .populate('studentId', 'name')
      .sort({ date: -1 })
      .limit(50);
      
    const formatted = transactions.map(t => ({
      id: t._id,
      receiptNo: t.receiptNo,
      date: t.date,
      description: t.description,
      type: t.type,
      amount: t.amount,
      method: t.method,
      studentName: t.studentId ? t.studentId.name : 'N/A'
    }));

    res.status(200).json(formatted);
  } catch (error) {
    console.error('[financeController.getTransactions]', error);
    res.status(error.statusCode || 500).json({ message: 'Failed to fetch transactions.' });
  }
};

exports.getChartData = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    
    // Aggregate by month for the last 6 months
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const [agg, payrollAgg] = await Promise.all([
      Transaction.aggregate([
        { $match: { schoolId, date: { $gte: sixMonthsAgo } } },
        {
          $group: {
            _id: {
              month: { $month: '$date' },
              type: '$type'
            },
            total: { $sum: '$amount' }
          },
        }
      ]),
      PayrollRecord.aggregate([
        { $match: { schoolId, status: 'paid', paidAt: { $gte: sixMonthsAgo } } },
        { $group: { _id: { month: { $month: '$paidAt' } }, total: { $sum: '$amount' } } },
      ]),
    ]);

    // Format for Recharts
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const chartData = [];

    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const mName = months[d.getMonth()];
      const mNum = d.getMonth() + 1;
      
      const income = agg.find(a => a._id.month === mNum && a._id.type === 'Fee')?.total || 0;
      const transactionExpenses = agg
        .filter(a => a._id.month === mNum && a._id.type !== 'Fee')
        .reduce((s, a) => s + a.total, 0);
      const payrollExpenses = payrollAgg.find(a => a._id.month === mNum)?.total || 0;
      const expense = transactionExpenses + payrollExpenses;
      
      chartData.push({ name: mName, Income: income, Expenses: expense });
    }

    res.status(200).json(chartData);
  } catch (error) {
    console.error('[financeController.getChartData]', error);
    res.status(error.statusCode || 500).json({ message: 'Failed to fetch chart data.' });
  }
};

exports.recordTransaction = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const body = req.body || {};
    const { type, method, description, studentId } = body;
    const amount = body.amount;
    const supportedTypes = ['Fee', 'Expense', 'Payroll', 'Charge'];
    const supportedMethods = ['Cash', 'M-Pesa', 'Bank Transfer'];
    if (!supportedTypes.includes(type)) {
      return res.status(400).json({ message: 'Choose a valid transaction type.' });
    }
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > 1000000000) {
      return res.status(400).json({ message: 'Transaction amount must be a positive number.' });
    }
    if (typeof description !== 'string' || !description.trim() || description.trim().length > 500) {
      return res.status(400).json({ message: 'Enter a description of 1–500 characters.' });
    }

    const settings = await FinanceSettings.findOne({ schoolId }).lean();
    const selectedMethod = method || settings?.defaultPaymentMethod || 'M-Pesa';
    const methodIsValid = selectedMethod === 'Charge'
      ? type === 'Charge'
      : supportedMethods.includes(selectedMethod)
        && (settings?.paymentMethods || supportedMethods).includes(selectedMethod);
    if (!methodIsValid) {
      return res.status(400).json({ message: 'Choose an enabled payment method.' });
    }

    if (type === 'Fee') {
      if (studentId) {
        if (typeof studentId !== 'string' || !mongoose.Types.ObjectId.isValid(studentId)) {
          return res.status(400).json({ message: 'Invalid student identifier.' });
        }
        const student = await Staff.findOne({ _id: studentId, schoolId, role: 'student' }).select('_id');
        if (!student) return res.status(404).json({ message: 'Student was not found in this school.' });
      }
    }

    const receiptPrefix = settings?.receiptPrefix || 'RCP';
    const receiptNo = `${receiptPrefix}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

    const tx = new Transaction({
      schoolId,
      studentId: type === 'Fee' && studentId ? studentId : null,
      type,
      amount,
      method: selectedMethod,
      description: description.trim(),
      receiptNo,
      createdBy: req.user._id
    });

    await tx.save();
    res.status(201).json({ message: 'Transaction recorded successfully.', transaction: tx });
  } catch (error) {
    console.error('[RECORD TX ERROR]', error);
    res.status(error.statusCode || 500).json({ message: 'Failed to record transaction.' });
  }
};