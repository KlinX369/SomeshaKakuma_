const Fee = require('../models/Fee');
const Payment = require('../models/Payment');

exports.getMyFees = async (req, res) => {
  try {
    const schoolId = req.user.schoolId;
    const studentId = req.user._id;

    const [fee, payments] = await Promise.all([
      Fee.findOne({ schoolId, studentId }).lean(),
      Payment.find({ schoolId, studentId, status: 'success' })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
    ]);

    const totalAmount = fee?.totalAmount || 0;
    const totalPaid = payments.reduce((s, p) => s + (p.amount || 0), 0);
    const balance = Math.max(0, totalAmount - totalPaid);

    const history = payments.map((p) => ({
      _id: p._id,
      amount: p.amount,
      phone: p.phone,
      purpose: p.purpose,
      receipt: p.mpesaReceiptNumber,
      paidAt: p.paidAt || p.createdAt,
    }));

    res.status(200).json({
      currency: fee?.currency || 'KES',
      academicYear: fee?.academicYear || '',
      term: fee?.term || '',
      totalAmount,
      totalPaid,
      balance,
      history,
    });
  } catch (err) {
    console.error('[STUDENT FEES ERROR]', err);
    res.status(500).json({ message: 'Failed to load fees.' });
  }
};