const express = require('express');
const router = express.Router();

const {
  listMyNotifications,
  unreadCount,
  markRead,
  markAllRead,
} = require('../controllers/notificationController');

const { protect } = require('../middleware/authMiddleware');

router.use(protect);

router.get('/', listMyNotifications);
router.get('/unread-count', unreadCount);
router.patch('/read-all', markAllRead);
router.patch('/:id/read', markRead);

module.exports = router;