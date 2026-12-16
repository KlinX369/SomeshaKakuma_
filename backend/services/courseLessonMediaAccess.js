const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const TOKEN_ISSUER = 'somesha-kakuma-course-media';
const TOKEN_AUDIENCE = 'course-lesson-media';
const TOKEN_PURPOSE = 'course-lesson-file';
const TOKEN_LIFETIME = '1h';

function mediaSigningSecret() {
  const authSecret = process.env.JWT_SECRET;
  if (!authSecret) throw new Error('JWT_SECRET is required to sign course media links.');
  return crypto.createHmac('sha256', authSecret).update(TOKEN_ISSUER).digest();
}

function createCourseLessonMediaToken({ userId, courseId, lessonId }) {
  return jwt.sign(
    { courseId: String(courseId), lessonId: String(lessonId), purpose: TOKEN_PURPOSE },
    mediaSigningSecret(),
    {
      subject: String(userId),
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
      expiresIn: TOKEN_LIFETIME,
    }
  );
}

function verifyCourseLessonMediaToken(token, { courseId, lessonId }) {
  if (typeof token !== 'string' || token.length > 2048) return null;

  try {
    const claims = jwt.verify(token, mediaSigningSecret(), {
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    });
    if (
      claims.purpose !== TOKEN_PURPOSE
      || claims.courseId !== String(courseId)
      || claims.lessonId !== String(lessonId)
      || typeof claims.sub !== 'string'
    ) {
      return null;
    }
    return { userId: claims.sub };
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) return null;
    throw error;
  }
}

module.exports = {
  createCourseLessonMediaToken,
  verifyCourseLessonMediaToken,
};
