const express = require('express');
const router = express.Router();
const uploadController = require('../controllers/uploadController');
const upload = require('../middleware/uploadMiddleware');
const { protect } = require('../middleware/authMiddleware');

// Protect the route so only authenticated users can upload
router.use(protect);

router.post('/', upload.single('file'), uploadController.uploadFile);

module.exports = router;