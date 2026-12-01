const express = require('express');
const router = express.Router();
const controller = require('../controllers/communicationsController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { upload } = require('../middleware/communicationUpload');

const participants = authorize('student', 'instructor', 'tutor');
const parseAttachments = (req, res, next) => upload.array('attachments', 5)(req, res, (error) => {
  if (!error) return next();
  const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : error.code?.startsWith('LIMIT_') ? 400 : 400;
  return res.status(status).json({ message: error.message || 'Invalid attachment.' });
});

router.use(protect);
router.get('/contexts', participants, controller.listContexts);
router.get('/discussions', participants, controller.listDiscussions);
router.get('/posts', participants, controller.listPosts);
router.post('/posts', participants, parseAttachments, controller.createPost);
router.post('/posts/:postId/comments', participants, parseAttachments, controller.createComment);
router.put('/posts/:postId/reaction', participants, controller.reactToPost);
router.get('/chat/teachers', authorize('student'), controller.listTeachers);
router.post('/chat/conversations', authorize('student'), controller.startConversation);
router.get('/chat/conversations', participants, controller.listConversations);
router.get('/chat/conversations/:conversationId/messages', participants, controller.listMessages);
router.post('/chat/conversations/:conversationId/messages', participants, parseAttachments, controller.sendMessage);
router.get('/attachments/:fileKey', controller.getAttachment);

router.get('/safeguarding/conversations', controller.monitorConversations);
router.get('/safeguarding/conversations/:conversationId/messages', controller.monitorMessages);
router.delete('/safeguarding/conversations/:conversationId', controller.deleteMonitoredConversation);
router.get('/safeguarding/audit', controller.listMonitoringAudit);
router.get('/safeguarding/officers', controller.listSafeguardingOfficers);
router.patch('/safeguarding/officers/:userId', controller.setSafeguardingOfficer);

module.exports = router;
