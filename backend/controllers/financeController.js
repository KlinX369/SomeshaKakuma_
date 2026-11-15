const Transaction = require('../models/Transaction');
const Staff = require('../models/Schema');

// Helper to ensure school scoping
const getSchoolId = (req) => {
  if (!req.user.schoolId) throw new Error('No school assigned to this user.');
  return req.user.schoolId;
};

exports.getFinanceStats = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    
    const allTx = await Transaction.find({ schoolId });
    
    const totalCollected = allTx.filter(t => t.type === 'Fee').reduce((sum, t) => sum + t.amount, 0);
    const totalExpenses = allTx.filter(t => t.type === 'Expense' || t.type === 'Payroll').reduce((sum, t) => sum + t.amount, 0);
    const netIncome = totalCollected - totalExpenses;
    
    // Mocking outstanding for now (requires an Invoice model in the future)
    const outstanding = 0; 

    res.status(200).json({
      totalCollected,
      totalExpenses,
      netIncome,
      outstanding
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch finance stats.' });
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
    res.status(500).json({ message: 'Failed to fetch transactions.' });
  }
};

exports.getChartData = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    
    // Aggregate by month for the last 6 months
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const agg = await Transaction.aggregate([
      { $match: { schoolId, date: { $gte: sixMonthsAgo } } },
      {
        $group: {
          _id: { 
            month: { $month: '$date' }, 
            type: '$type' 
          },
          total: { $sum: '$amount' }
        }
      }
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
      const expense = agg.filter(a => a._id.month === mNum && a._id.type !== 'Fee').reduce((s, a) => s + a.total, 0);
      
      chartData.push({ name: mName, Income: income, Expenses: expense });
    }

    res.status(200).json(chartData);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch chart data.' });
  }
};

exports.recordTransaction = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { type, amount, method, description, studentId } = req.body;

    const receiptNo = `RCP-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 1000)}`;

    const tx = new Transaction({
      schoolId,
      studentId: type === 'Fee' ? studentId : null,
      type,
      amount: Number(amount),
      method,
      description,
      receiptNo,
      createdBy: req.user._id
    });

    await tx.save();
    res.status(201).json({ message: 'Transaction recorded successfully.', transaction: tx });
  } catch (error) {
    console.error('[RECORD TX ERROR]', error);
    res.status(500).json({ message: 'Failed to record transaction.' });
  }
};