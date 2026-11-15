const FileAsset = require('../models/FileAsset');

exports.uploadFile = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded.' });

    const { context } = req.body;
    const baseUrl = process.env.BACKEND_URL || 'http://localhost:5000';
    const fileUrl = `${baseUrl}/uploads/${req.file.filename}`;

    const fileAsset = new FileAsset({
      // CHANGED: Fallback to null if user does not have a schoolId
      schoolId: req.user.schoolId || null,
      uploaderId: req.user._id,
      originalName: req.file.originalname,
      fileName: req.file.filename,
      mimeType: req.file.mimetype,
      size: req.file.size,
      url: fileUrl,
      context: context || 'OTHER'
    });

    await fileAsset.save();
    res.status(201).json({ message: 'File uploaded successfully', file: fileAsset });
  } catch (error) {
    console.error('[UPLOAD ERROR]', error);
    res.status(500).json({ message: 'File upload failed.' });
  }
};