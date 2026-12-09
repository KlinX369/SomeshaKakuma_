const fs = require('fs');
const path = require('path');
const Schema = require('../models/Schema');
const { UPLOAD_ROOT, hasValidFileSignature } = require('../middleware/upload');

async function removeUploadedFile(filePath) {
  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('[PROFILE_AVATAR_CLEANUP_ERROR]', error);
  }
}

exports.updateProfileAvatar = async (req, res) => {
  if (!req.file || !req.user?._id) {
    return res.status(400).json({ message: 'Choose a profile photo to upload.' });
  }

  const expectedDirectory = path.resolve(UPLOAD_ROOT, 'profile-avatar', String(req.user._id));
  if (path.resolve(path.dirname(req.file.path)) !== expectedDirectory) {
    await removeUploadedFile(req.file.path);
    return res.status(400).json({ message: 'The profile photo upload location is invalid.' });
  }

  try {
    if (!await hasValidFileSignature(req.file.path, req.file.mimetype)) {
      await removeUploadedFile(req.file.path);
      return res.status(400).json({ message: 'The uploaded file is not a valid PNG, JPEG, or WebP image.' });
    }

    const user = await Schema.findById(req.user._id);
    if (!user || !user.isActive) {
      await removeUploadedFile(req.file.path);
      return res.status(401).json({ message: 'Account not available.' });
    }

    const avatar = `${req.protocol}://${req.get('host')}/uploads/profile-avatar/${encodeURIComponent(String(user._id))}/${encodeURIComponent(req.file.filename)}`;
    user.avatar = avatar;
    user.photoUrl = avatar;
    await user.save();

    return res.status(200).json({
      message: 'Profile photo updated.',
      user: { avatar, photoUrl: avatar },
    });
  } catch (error) {
    await removeUploadedFile(req.file.path);
    console.error('[PROFILE_AVATAR_UPDATE_ERROR]', error);
    return res.status(500).json({ message: 'Failed to update profile photo.' });
  }
};
