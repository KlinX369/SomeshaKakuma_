const mongoose = require('mongoose');
const PlatformFeedbackReport = require('../models/PlatformFeedbackReport');

const CATEGORIES = ['bug', 'crash', 'access', 'content', 'billing', 'suggestion', 'other'];
const STATUSES = ['open', 'in_review', 'resolved', 'closed'];

function cleanText(value, maxLength) {
  return String(value || '').trim().slice(0, maxLength);
}

function reportError(res, error, fallback, tag) {
  if (error?.statusCode) return res.status(error.statusCode).json({ message: error.message });
  console.error(tag, error);
  return res.status(500).json({ message: fallback });
}

exports.createReport = async (req, res) => {
  try {
    const category = String(req.body?.category || '');
    const title = cleanText(req.body?.title, 120);
    const description = cleanText(req.body?.description, 5000);
    const impact = String(req.body?.impact || 'normal');
    if (!CATEGORIES.includes(category)) {
      return res.status(400).json({ message: 'Choose a valid report category.' });
    }
    if (title.length < 5) return res.status(400).json({ message: 'Add a title of at least 5 characters.' });
    if (description.length < 20) return res.status(400).json({ message: 'Describe the problem in at least 20 characters.' });
    if (!['low', 'normal', 'high'].includes(impact)) {
      return res.status(400).json({ message: 'Choose a valid impact level.' });
    }

    const report = await PlatformFeedbackReport.create({
      reporterId: req.user._id,
      reporterName: cleanText(req.user.name, 120) || 'Platform user',
      reporterEmail: cleanText(req.user.email, 254),
      reporterRole: cleanText(req.user.role, 40),
      category,
      title,
      description,
      impact,
      pageUrl: cleanText(req.body?.pageUrl, 500),
      userAgent: cleanText(req.body?.userAgent, 500),
    });
    return res.status(201).json({
      message: 'Thanks for letting us know. Your report has been sent to the platform team.',
      report: {
        id: String(report._id),
        status: report.status,
        createdAt: report.createdAt,
      },
    });
  } catch (error) {
    return reportError(res, error, 'Unable to send your report.', '[PLATFORM FEEDBACK CREATE ERROR]');
  }
};

exports.listReports = async (req, res) => {
  try {
    const page = req.query.page === undefined ? 1 : Number(req.query.page);
    const requestedLimit = req.query.limit === undefined ? 25 : Number(req.query.limit);
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000000 ||
        !Number.isSafeInteger(requestedLimit) || requestedLimit < 1) {
      return res.status(400).json({ message: 'Page and limit must be positive integers.' });
    }
    const limit = Math.min(100, requestedLimit);
    const status = req.query.status === undefined ? '' : String(req.query.status);
    const category = req.query.category === undefined ? '' : String(req.query.category);
    if ((status && status !== 'all' && !STATUSES.includes(status)) ||
        (category && !CATEGORIES.includes(category))) {
      return res.status(400).json({ message: 'Choose a valid report status or category filter.' });
    }
    const filter = {};
    if (status && status !== 'all') filter.status = status;
    if (category) filter.category = category;
    const [reports, total] = await Promise.all([
      PlatformFeedbackReport.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      PlatformFeedbackReport.countDocuments(filter),
    ]);
    return res.json({ reports, total, page, pages: Math.ceil(total / limit) });
  } catch (error) {
    return reportError(res, error, 'Unable to load feedback reports.', '[PLATFORM FEEDBACK LIST ERROR]');
  }
};

exports.updateReport = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.reportId)) {
      return res.status(404).json({ message: 'Feedback report not found.' });
    }
    const status = String(req.body?.status || '');
    if (!STATUSES.includes(status)) return res.status(400).json({ message: 'Choose a valid report status.' });
    const report = await PlatformFeedbackReport.findById(req.params.reportId);
    if (!report) return res.status(404).json({ message: 'Feedback report not found.' });
    report.status = status;
    if (req.body?.adminNote !== undefined) report.adminNote = cleanText(req.body.adminNote, 3000);
    report.reviewedBy = req.user._id;
    report.reviewedAt = new Date();
    await report.save();
    return res.json({ report });
  } catch (error) {
    return reportError(res, error, 'Unable to update the feedback report.', '[PLATFORM FEEDBACK UPDATE ERROR]');
  }
};
