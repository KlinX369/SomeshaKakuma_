const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const Schema = require('../models/Schema');
const { UPLOAD_ROOT } = require('../middleware/upload');
const { updateProfileAvatar } = require('../controllers/profileAvatarController');

test('profile avatar upload persists the authenticated account photo URL', async (t) => {
  const userId = `avatar-test-${process.pid}-${Date.now()}`;
  const filename = 'photo.png';
  const directory = path.join(UPLOAD_ROOT, 'profile-avatar', userId);
  const filePath = path.join(directory, filename);
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(filePath, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

  const originalFindById = Schema.findById;
  const user = {
    _id: userId,
    isActive: true,
    avatar: '',
    photoUrl: '',
    async save() {},
  };
  Schema.findById = async (id) => (String(id) === userId ? user : null);
  t.after(() => {
    Schema.findById = originalFindById;
    fs.rmSync(directory, { recursive: true, force: true });
  });

  let statusCode = 200;
  let body;
  const response = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(value) {
      body = value;
      return this;
    },
  };

  await updateProfileAvatar({
    file: { path: filePath, filename, mimetype: 'image/png' },
    user: { _id: userId },
    protocol: 'http',
    get: () => 'localhost:5000',
  }, response);

  const expectedUrl = `http://localhost:5000/uploads/profile-avatar/${userId}/${filename}`;
  assert.equal(statusCode, 200);
  assert.equal(user.avatar, expectedUrl);
  assert.equal(user.photoUrl, expectedUrl);
  assert.deepEqual(body.user, { avatar: expectedUrl, photoUrl: expectedUrl });
});
