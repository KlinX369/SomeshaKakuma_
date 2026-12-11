const mongoose = require('mongoose');
const Announcement = require('../models/Announcement');
const Notification = require('../models/Notification');
const School = require('../models/School');
const Staff = require('../models/Schema');
const { withMongoRetry } = require('../utils/mongoRetry');

const getSchoolId = (req) => {
  if (!req.user.schoolId) {
    const err = new Error('No school assigned to this admin.');
    err.statusCode = 403;
    throw err;
  }
  return req.user.schoolId;
};

const respondError = (res, error, fallback, tag) => {
  const status = error?.statusCode || 500;
  if (status >= 500 && tag) console.error(tag, error);
  return res.status(status).json({ message: error?.statusCode ? error.message : (fallback || 'Request failed.') });
};

/* =========================================================
   SCHEDULER: flip scheduled → live and live → expired
   Runs once per minute; safe for multi-instance deploys.
   ========================================================= */
let schedulerStarted = false;
let schedulerRunning = false;
let schedulerTimer;
function startScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;
  schedulerTimer = setInterval(async () => {
    if (schedulerRunning || mongoose.connection.readyState !== 1) return;
    schedulerRunning = true;
    try {
      const now = new Date();
      await withMongoRetry(() => Announcement.updateMany(
        { status: 'scheduled', publishAt: mongoose.trusted({ $ne: null, $lte: now }) },
        { $set: { status: 'live', publishedAt: now } }
      ));
      await withMongoRetry(() => Announcement.updateMany(
        { status: 'live', expiresAt: mongoose.trusted({ $ne: null, $lte: now }) },
        { $set: { status: 'expired' } }
      ));
    } catch (e) {
      console.error('[ANNOUNCEMENT SCHEDULER]', e.message);
    } finally {
      schedulerRunning = false;
    }
  }, 60 * 1000);
  schedulerTimer.unref();
}

exports.startScheduler = startScheduler;

/* =========================================================
   GET org-wide announcements (unchanged)
   ========================================================= */
exports.getOrgAnnouncements = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const school = await School.findById(schoolId).select('orgId').lean();
    if (!school?.orgId) return res.status(200).json({ items: [], total: 0 });

    const query = {
      orgId: school.orgId,
      schoolId: null,
      $or: [
        { targetSchools: { $size: 0 } },
        { targetSchools: schoolId },
      ],
      status: { $in: ['live', 'expired'] }, // visible to recipients
    };

    const [items, total] = await Promise.all([
      Announcement.find(query)
        .populate('targetSchools', 'name code')
        .populate('createdBy', 'name email')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      Announcement.countDocuments(query),
    ]);

    res.status(200).json({ items, total });
  } catch (error) {
    respondError(res, error, 'Failed to load org announcements.', '[ORG ANNOUNCEMENTS LIST]');
  }
};

/* =========================================================
   GET school-personal announcements (unchanged, plus status filter)
   ========================================================= */
exports.getSchoolAnnouncements = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { status } = req.query;
    const query = { schoolId };
    if (status) query.status = status;

    const [items, total] = await Promise.all([
      Announcement.find(query)
        .populate('createdBy', 'name email')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      Announcement.countDocuments(query),
    ]);

    res.status(200).json({ items, total });
  } catch (error) {
    respondError(res, error, 'Failed to load school announcements.', '[SCHOOL ANNOUNCEMENTS LIST]');
  }
};

/* =========================================================
   POST — create school-personal announcement
   NEW: accepts audience, channels, publishAt, expiresAt, status
   ========================================================= */
exports.createSchoolAnnouncement = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const school = await School.findById(schoolId).select('orgId').lean();
    if (!school) return res.status(404).json({ message: 'School not found.' });

    const {
      title, content, priority, attachments,
      audience, channels, publishAt, expiresAt, status,
    } = req.body || {};
    if (!title || !String(title).trim()) return res.status(400).json({ message: 'Title is required.' });
    if (!content || !String(content).trim()) return res.status(400).json({ message: 'Content is required.' });

    const cleanAttachments = Array.isArray(attachments)
      ? attachments
          .filter((a) => a && a.url && a.fileName)
          .map((a) => ({
            url: String(a.url),
            fileName: String(a.fileName),
            mimeType: String(a.mimeType || ''),
            size: Number(a.size) || 0,
          }))
      : [];

    // NEW: audience sanitization
    const cleanAudience = {
      type: ['all', 'roles', 'classes', 'streams', 'individuals'].includes(audience?.type) ? audience.type : 'all',
      roles: Array.isArray(audience?.roles) ? audience.roles.filter(r => typeof r === 'string') : [],
      classIds: Array.isArray(audience?.classIds) ? audience.classIds : [],
      streamIds: Array.isArray(audience?.streamIds) ? audience.streamIds : [],
      userIds: Array.isArray(audience?.userIds) ? audience.userIds : [],
    };

    const cleanChannels = {
      inApp: channels?.inApp !== false,
      email: Boolean(channels?.email),
      sms: Boolean(channels?.sms),
    };

    // NEW: lifecycle
    const parsedPublish = publishAt ? new Date(publishAt) : null;
    const parsedExpires = expiresAt ? new Date(expiresAt) : null;
    let statusFinal = 'live';
    if (status === 'draft') statusFinal = 'draft';
    else if (parsedPublish && parsedPublish > new Date()) statusFinal = 'scheduled';

    const ann = await Announcement.create({
      title: String(title).trim().slice(0, 200),
      content: String(content).trim().slice(0, 5000),
      schoolId,
      orgId: school.orgId,
      targetSchools: [],
      priority: ['normal', 'high', 'urgent'].includes(priority) ? priority : 'normal',
      attachments: cleanAttachments,
      createdBy: req.user._id,
      audience: cleanAudience,
      channels: cleanChannels,
      publishAt: parsedPublish,
      publishedAt: statusFinal === 'live' ? new Date() : null,
      expiresAt: parsedExpires,
      status: statusFinal,
    });
    await ann.populate('createdBy', 'name email');

    // NEW: dispatch notifications for live announcements
    if (statusFinal === 'live' && cleanChannels.inApp) {
      dispatchNotifications(ann, schoolId).catch(e => console.error('[ANN NOTIFY ERROR]', e.message));
    }

    res.status(201).json({ message: 'School announcement posted.', announcement: ann });
  } catch (error) {
    respondError(res, error, 'Failed to create announcement.', '[CREATE SCHOOL ANNOUNCEMENT]');
  }
};

/* =========================================================
   PATCH — update school-personal announcement
   ========================================================= */
exports.updateSchoolAnnouncement = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { id } = req.params;
    const { title, content, priority, attachments, audience, channels, publishAt, expiresAt, status } = req.body || {};

    const ann = await Announcement.findOne({ _id: id, schoolId });
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' });

    if (title !== undefined) {
      if (!String(title).trim()) return res.status(400).json({ message: 'Title cannot be empty.' });
      ann.title = String(title).trim().slice(0, 200);
    }
    if (content !== undefined) {
      if (!String(content).trim()) return res.status(400).json({ message: 'Content cannot be empty.' });
      ann.content = String(content).trim().slice(0, 5000);
    }
    if (priority !== undefined && ['normal', 'high', 'urgent'].includes(priority)) {
      ann.priority = priority;
    }
    if (attachments !== undefined) {
      ann.attachments = Array.isArray(attachments)
        ? attachments
            .filter((a) => a && a.url && a.fileName)
            .map((a) => ({
              url: String(a.url),
              fileName: String(a.fileName),
              mimeType: String(a.mimeType || ''),
              size: Number(a.size) || 0,
            }))
        : [];
    }
    if (audience && typeof audience === 'object') {
      ann.audience = {
        type: ['all', 'roles', 'classes', 'streams', 'individuals'].includes(audience.type) ? audience.type : ann.audience?.type || 'all',
        roles: Array.isArray(audience.roles) ? audience.roles.filter(r => typeof r === 'string') : ann.audience?.roles || [],
        classIds: Array.isArray(audience.classIds) ? audience.classIds : ann.audience?.classIds || [],
        streamIds: Array.isArray(audience.streamIds) ? audience.streamIds : ann.audience?.streamIds || [],
        userIds: Array.isArray(audience.userIds) ? audience.userIds : ann.audience?.userIds || [],
      };
    }
    if (channels && typeof channels === 'object') {
      ann.channels = {
        inApp: channels.inApp !== false,
        email: Boolean(channels.email),
        sms: Boolean(channels.sms),
      };
    }
    if (publishAt !== undefined) ann.publishAt = publishAt ? new Date(publishAt) : null;
    if (expiresAt !== undefined) ann.expiresAt = expiresAt ? new Date(expiresAt) : null;
    if (status && ['draft', 'scheduled', 'live', 'archived'].includes(status)) {
      ann.status = status;
      if (status === 'live' && !ann.publishedAt) ann.publishedAt = new Date();
      if (status === 'archived') ann.archivedAt = new Date();
    }

    await ann.save();
    await ann.populate('createdBy', 'name email');

    res.status(200).json({ message: 'Announcement updated.', announcement: ann });
  } catch (error) {
    respondError(res, error, 'Failed to update announcement.', '[UPDATE SCHOOL ANNOUNCEMENT]');
  }
};

/* =========================================================
   DELETE — school-personal announcement (unchanged)
   ========================================================= */
exports.deleteSchoolAnnouncement = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const { id } = req.params;
    const ann = await Announcement.findOneAndDelete({ _id: id, schoolId });
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' });

    await Notification.deleteMany({ relatedId: ann._id, type: 'school_announcement' });

    res.status(200).json({ message: 'Announcement deleted.' });
  } catch (error) {
    respondError(res, error, 'Failed to delete announcement.', '[DELETE SCHOOL ANNOUNCEMENT]');
  }
};

/* =========================================================
   NEW: POST /:id/publish — flip draft/scheduled → live
   ========================================================= */
exports.publishAnnouncement = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const ann = await Announcement.findOne({ _id: req.params.id, schoolId });
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' });
    if (ann.status === 'live') return res.status(400).json({ message: 'Already live.' });
    if (ann.status === 'archived') return res.status(400).json({ message: 'Cannot publish an archived announcement.' });

    ann.status = 'live';
    ann.publishedAt = new Date();
    ann.publishAt = ann.publishAt || new Date();
    await ann.save();

    if (ann.channels?.inApp) {
      dispatchNotifications(ann, schoolId).catch(e => console.error('[ANN NOTIFY ERROR]', e.message));
    }

    res.status(200).json({ message: 'Announcement published.', announcement: ann });
  } catch (error) {
    respondError(res, error, 'Failed to publish.', '[ANN PUBLISH]');
  }
};

/* =========================================================
   NEW: POST /:id/archive
   ========================================================= */
exports.archiveAnnouncement = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const ann = await Announcement.findOne({ _id: req.params.id, schoolId });
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' });

    ann.status = 'archived';
    ann.archivedAt = new Date();
    await ann.save();
    res.status(200).json({ message: 'Announcement archived.', announcement: ann });
  } catch (error) {
    respondError(res, error, 'Failed to archive.', '[ANN ARCHIVE]');
  }
};

/* =========================================================
   NEW: POST /:id/duplicate — clone as new draft
   ========================================================= */
exports.duplicateAnnouncement = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const src = await Announcement.findOne({ _id: req.params.id, schoolId }).lean();
    if (!src) return res.status(404).json({ message: 'Announcement not found.' });

    const copy = await Announcement.create({
      title: `${src.title} (copy)`.slice(0, 200),
      content: src.content,
      createdBy: req.user._id,
      orgId: src.orgId,
      schoolId,
      targetSchools: [],
      attachments: src.attachments,
      priority: src.priority,
      audience: src.audience,
      channels: src.channels,
      status: 'draft',
      publishAt: null,
      expiresAt: null,
    });

    res.status(201).json({ message: 'Duplicated as draft.', announcement: copy });
  } catch (error) {
    respondError(res, error, 'Failed to duplicate.', '[ANN DUPLICATE]');
  }
};

/* =========================================================
   NEW: GET /:id/readers — who read this?
   ========================================================= */
exports.getAnnouncementReaders = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const ann = await Announcement.findOne({ _id: req.params.id, schoolId }).lean();
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' });

    const readBy = ann.readBy || [];
    const readerIds = readBy.map(r => r.userId);
    const readers = await Staff.find({ _id: { $in: readerIds } })
      .select('name email role')
      .lean();
    const byId = new Map(readers.map(r => [String(r._id), r]));

    const enriched = readBy.map(r => {
      const u = byId.get(String(r.userId));
      return {
        userId: r.userId,
        readAt: r.readAt,
        name: u?.name || 'Unknown',
        email: u?.email || '',
        role: u?.role || '',
      };
    });

    res.status(200).json({ readCount: enriched.length, readers: enriched });
  } catch (error) {
    respondError(res, error, 'Failed to load readers.', '[ANN READERS]');
  }
};

/* =========================================================
   NEW: PATCH /:id/read — mark read by current user
   ========================================================= */
exports.markAnnouncementRead = async (req, res) => {
  try {
    const userId = req.user._id;
    const ann = await Announcement.findById(req.params.id);
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' });

    const already = (ann.readBy || []).some(r => String(r.userId) === String(userId));
    if (!already) {
      ann.readBy.push({ userId, readAt: new Date() });
      await ann.save();
    }
    res.status(200).json({ message: 'Marked as read.' });
  } catch (error) {
    respondError(res, error, 'Failed to mark read.', '[ANN MARK READ]');
  }
};

/* =========================================================
   NEW: helper — dispatch notifications to recipients
   ========================================================= */
async function dispatchNotifications(ann, schoolId) {
  try {
    const { notify } = require('./notificationController');
    const audience = ann.audience || { type: 'all' };

    let recipients = [];
    let recipientRole = 'student';

    if (audience.type === 'all') {
      recipients = await Staff.find({ schoolId, isActive: true }).distinct('_id');
    } else if (audience.type === 'roles' && audience.roles?.length) {
      recipients = await Staff.find({
        schoolId, isActive: true, role: { $in: audience.roles },
      }).distinct('_id');
      if (audience.roles.length === 1) recipientRole = audience.roles[0];
    } else if (audience.type === 'classes' && audience.classIds?.length) {
      recipients = await Staff.find({
        schoolId, isActive: true, role: 'student', classId: { $in: audience.classIds },
      }).distinct('_id');
    } else if (audience.type === 'streams' && audience.streamIds?.length) {
      recipients = await Staff.find({
        schoolId, isActive: true, role: 'student', streamId: { $in: audience.streamIds },
      }).distinct('_id');
    } else if (audience.type === 'individuals' && audience.userIds?.length) {
      recipients = audience.userIds;
    }

    if (recipients.length === 0) return;

    // Chunk to avoid huge insertMany (Notification has index on recipientId)
    const chunkSize = 200;
    for (let i = 0; i < recipients.length; i += chunkSize) {
      const slice = recipients.slice(i, i + chunkSize);
      await notify({
        schoolId,
        recipientIds: slice,
        recipientRole,
        type: 'school_announcement',
        title: ann.title,
        message: (ann.content || '').slice(0, 200),
        relatedId: ann._id,
        link: 'announcements',
      });
    }
  } catch (err) {
    console.error('[DISPATCH ANNOUNCEMENT NOTIFICATIONS ERROR]', err.message);
  }
}