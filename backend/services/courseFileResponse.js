const fs = require('fs');

function parseByteRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!match || (!match[1] && !match[2])) return false;

  let start;
  let end;
  if (match[1]) {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
  } else {
    const suffixLength = Number(match[2]);
    if (!suffixLength) return false;
    start = Math.max(size - suffixLength, 0);
    end = size - 1;
  }

  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= size) {
    return false;
  }
  return { start, end: Math.min(end, size - 1) };
}

function safeInlineFileName(fileName) {
  const normalized = String(fileName || 'course-resource')
    .replace(/[\r\n"]/g, '')
    .replace(/[^\w .()-]/g, '_')
    .slice(0, 255);
  return encodeURIComponent(normalized).replace(/['()]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
}

async function sendCourseFile(req, res, filePath, mimeType, fileName) {
  const stat = await fs.promises.stat(filePath);
  if (!stat.isFile()) {
    const error = new Error('Course file not found.');
    error.statusCode = 404;
    throw error;
  }

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', mimeType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${safeInlineFileName(fileName)}`);
  res.setHeader('Accept-Ranges', 'bytes');

  if (req.method === 'HEAD') {
    res.setHeader('Content-Length', stat.size);
    return res.status(200).end();
  }

  const range = parseByteRange(req.headers.range, stat.size);
  if (range === false) {
    res.setHeader('Content-Range', `bytes */${stat.size}`);
    return res.status(416).end();
  }

  if (range) {
    res.status(206);
    res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${stat.size}`);
    res.setHeader('Content-Length', range.end - range.start + 1);
    const stream = fs.createReadStream(filePath, range);
    stream.on('error', (error) => {
      console.error('[COURSE FILE STREAM ERROR]', error);
      res.destroy(error);
    });
    return stream.pipe(res);
  }

  res.setHeader('Content-Length', stat.size);
  const stream = fs.createReadStream(filePath);
  stream.on('error', (error) => {
    console.error('[COURSE FILE STREAM ERROR]', error);
    res.destroy(error);
  });
  return stream.pipe(res);
}

module.exports = {
  parseByteRange,
  sendCourseFile,
};
