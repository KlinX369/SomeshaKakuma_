const Notification = require('../models/Notification');

/**
 * Fire-and-forget notification creation.
 * Never throws — failures are logged so business logic is unaffected.
 */
async function notify({
  schoolId,
  recipientIds = [],
  recipientRole = 'student',
  type,
  title,
  message = '',
  relatedId = null,
  classSubjectId = null,
  link = '',
}) {
  try {
    if (!schoolId || !type || !title) return;
    const recipients = Array.from(new Set((recipientIds || []).filter(Boolean).map(String)));
    if (recipients.length === 0) return;

    const docs = recipients.map((recipientId) => ({
      schoolId,
      recipientId,
      recipientRole,
      type,
      title,
      message,
      relatedId,
      classSubjectId,
      link,
    }));

    await Notification.insertMany(docs, { ordered: false });
  } catch (err) {
    console.error('[NOTIFICATION CREATE ERROR]', err);
  }
}

exports.notify = notify;

exports.listMyNotifications = async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 20, 100);
    const page = Math.max(Number(req.query.page) || 1, 1);

    const [items, total, unread] = await Promise.all([
      Notification.find({ recipientId: req.user._id })
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Notification.countDocuments({ recipientId: req.user._id }),
      Notification.countDocuments({ recipientId: req.user._id, isRead: false }),
    ]);

    res.status(200).json({ items, total, unread, page, limit });
  } catch (error) {
    const status = error?.statusCode || 500;
    if (status >= 500) console.error('[NOTIFICATIONS LIST ERROR]', error);
    res.status(status).json({ message: error?.statusCode ? error.message : 'Failed to load notifications.' });
  }
};

exports.unreadCount = async (req, res) => {
  try {
    const count = await Notification.countDocuments({ recipientId: req.user._id, isRead: false });
    res.status(200).json({ count });
  } catch (error) {
    const status = error?.statusCode || 500;
    if (status >= 500) console.error('[NOTIFICATIONS COUNT ERROR]', error);
    res.status(status).json({ message: error?.statusCode ? error.message : 'Failed to load unread count.' });
  }
};

exports.markRead = async (req, res) => {
  try {
    const n = await Notification.findOneAndUpdate(
      { _id: req.params.id, recipientId: req.user._id },
      { isRead: true, readAt: new Date() },
      { returnDocument: 'after' }
    );
    if (!n) return res.status(404).json({ message: 'Notification not found.' });
    res.status(200).json({ notification: n });
  } catch (error) {
    const status = error?.statusCode || 500;
    if (status >= 500) console.error('[NOTIFICATIONS MARK READ ERROR]', error);
    res.status(status).json({ message: error?.statusCode ? error.message : 'Failed to mark as read.' });
  }
};

exports.markAllRead = async (req, res) => {
  try {
    await Notification.updateMany(
      { recipientId: req.user._id, isRead: false },
      { isRead: true, readAt: new Date() }
    );
    res.status(200).json({ message: 'All notifications marked as read.' });
  } catch (error) {
    const status = error?.statusCode || 500;
    if (status >= 500) console.error('[NOTIFICATIONS MARK ALL READ ERROR]', error);
    res.status(status).json({ message: error?.statusCode ? error.message : 'Failed to mark all as read.' });
  }
};