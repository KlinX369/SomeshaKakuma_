const courseGenerationTypes = {
  '.pdf': { extension: '.pdf', mimeTypes: ['application/pdf'] },
  '.png': { extension: '.png', mimeTypes: ['image/png'] },
  '.jpg': { extension: '.jpg', mimeTypes: ['image/jpeg'] },
  '.jpeg': { extension: '.jpg', mimeTypes: ['image/jpeg'] },
  '.webp': { extension: '.webp', mimeTypes: ['image/webp'] },
  '.docx': {
    extension: '.docx',
    mimeTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  },
  '.pptx': {
    extension: '.pptx',
    mimeTypes: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  },
  '.txt': { extension: '.txt', mimeTypes: ['text/plain'] },
  '.md': { extension: '.md', mimeTypes: ['text/markdown'] },
  '.csv': {
    extension: '.csv',
    mimeTypes: ['text/csv', 'application/csv', 'application/vnd.ms-excel', 'application/x-csv', 'text/plain'],
  },
  '.mp4': { extension: '.mp4', mimeTypes: ['video/mp4'] },
  '.webm': { extension: '.webm', mimeTypes: ['video/webm'] },
  '.mov': { extension: '.mov', mimeTypes: ['video/quicktime'] },
  '.mkv': { extension: '.mkv', mimeTypes: ['video/x-matroska'] },
  '.avi': { extension: '.avi', mimeTypes: ['video/x-msvideo'] },
  '.mpeg': { extension: '.mpeg', mimeTypes: ['video/mpeg'] },
  '.mpg': { extension: '.mpg', mimeTypes: ['video/mpeg'] },
  '.3gp': { extension: '.3gp', mimeTypes: ['video/3gpp'] },
  '.mp3': { extension: '.mp3', mimeTypes: ['audio/mpeg'] },
  '.wav': { extension: '.wav', mimeTypes: ['audio/wav', 'audio/x-wav'] },
  '.m4a': { extension: '.m4a', mimeTypes: ['audio/mp4', 'audio/x-m4a'] },
  '.aac': { extension: '.aac', mimeTypes: ['audio/aac'] },
  '.ogg': { extension: '.ogg', mimeTypes: ['audio/ogg'] },
  '.flac': { extension: '.flac', mimeTypes: ['audio/flac'] },
  '.weba': { extension: '.weba', mimeTypes: ['audio/webm'] },
};

const COURSE_GENERATION_MIME_TYPES = [...new Set(
  Object.values(courseGenerationTypes).flatMap((type) => type.mimeTypes)
)];

function hasCourseGenerationSignature(bytes, mimeType) {
  if (mimeType === 'application/pdf') return bytes.subarray(0, 5).toString() === '%PDF-';
  if (mimeType === 'image/png') {
    return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (mimeType === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mimeType === 'image/webp') return bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP';
  if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      mimeType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation') {
    return bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  }
  if (mimeType === 'text/plain' || mimeType === 'text/markdown') {
    if (bytes.includes(0)) return false;
    const text = bytes.toString('utf8');
    return Buffer.from(text, 'utf8').equals(bytes);
  }
  if (['text/csv', 'application/csv', 'application/vnd.ms-excel', 'application/x-csv'].includes(mimeType)) {
    if (bytes.includes(0)) return false;
    const text = bytes.toString('utf8');
    return Buffer.from(text, 'utf8').equals(bytes);
  }
  if ([
    'video/mp4',
    'video/quicktime',
    'video/3gpp',
    'audio/mp4',
    'audio/x-m4a',
  ].includes(mimeType)) return bytes.subarray(4, 8).toString() === 'ftyp';
  if (mimeType === 'video/webm' || mimeType === 'video/x-matroska' || mimeType === 'audio/webm') {
    return bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  }
  if (mimeType === 'video/x-msvideo') {
    return bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'AVI ';
  }
  if (mimeType === 'video/mpeg') {
    return bytes.subarray(0, 4).equals(Buffer.from([0, 0, 1, 0xba]))
      || bytes.subarray(0, 4).equals(Buffer.from([0, 0, 1, 0xb3]));
  }
  if (mimeType === 'audio/mpeg') {
    return bytes.subarray(0, 3).toString() === 'ID3'
      || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
  }
  if (mimeType === 'audio/wav' || mimeType === 'audio/x-wav') {
    return bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WAVE';
  }
  if (mimeType === 'audio/aac') return bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0;
  if (mimeType === 'audio/ogg') return bytes.subarray(0, 4).toString() === 'OggS';
  if (mimeType === 'audio/flac') return bytes.subarray(0, 4).toString() === 'fLaC';
  return false;
}

module.exports = {
  courseGenerationTypes,
  COURSE_GENERATION_MIME_TYPES,
  hasCourseGenerationSignature,
};
