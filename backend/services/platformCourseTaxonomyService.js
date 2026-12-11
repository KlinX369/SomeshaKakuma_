const mongoose = require('mongoose');
const PlatformCourse = require('../models/PlatformCourse');
const PlatformCourseTaxonomyOption = require('../models/PlatformCourseTaxonomyOption');

const OPTION_TYPES = new Set(['category', 'level']);
const DEFAULT_LEVELS = ['Beginner', 'Intermediate', 'Advanced'];

function invalidRequest(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function normalizeOption(type, value) {
  const normalizedType = String(type || '').trim().toLowerCase();
  if (!OPTION_TYPES.has(normalizedType)) {
    throw invalidRequest('Choose a course category or level.');
  }
  const normalizedValue = String(value || '').trim().replace(/\s+/g, ' ');
  const maxLength = normalizedType === 'category' ? 120 : 80;
  if (!normalizedValue || normalizedValue.length > maxLength) {
    throw invalidRequest(`Enter a ${normalizedType} between 1 and ${maxLength} characters.`);
  }
  return {
    type: normalizedType,
    value: normalizedValue,
    normalizedValue: normalizedValue.toLowerCase(),
  };
}

async function seedExistingOptions(createdBy) {
  const [categories, levels] = await Promise.all([
    PlatformCourse.distinct('category'),
    PlatformCourse.distinct('level'),
  ]);
  const candidates = [
    ...categories.filter((value) => typeof value === 'string').map((value) => ({ type: 'category', value })),
    ...levels.filter((value) => typeof value === 'string').map((value) => ({ type: 'level', value })),
    ...DEFAULT_LEVELS.map((value) => ({ type: 'level', value })),
  ];
  const operations = [];
  const seen = new Set();
  candidates.forEach((candidate) => {
    const maxLength = candidate.type === 'category' ? 120 : 80;
    if (!candidate.value.trim() || candidate.value.trim().length > maxLength) return;
    const fields = normalizeOption(candidate.type, candidate.value);
    if (!createdBy || !fields.value) return;
    const key = `${fields.type}:${fields.normalizedValue}`;
    if (seen.has(key)) return;
    seen.add(key);
    operations.push({
      updateOne: {
        filter: { type: fields.type, normalizedValue: fields.normalizedValue },
        update: { $setOnInsert: { ...fields, isActive: true, createdBy } },
        upsert: true,
      },
    });
  });
  if (operations.length) {
    try {
      await PlatformCourseTaxonomyOption.bulkWrite(operations, { ordered: false });
    } catch (error) {
      const duplicateOnly = error.code === 11000
        || (Array.isArray(error.writeErrors) && error.writeErrors.length > 0
          && error.writeErrors.every((writeError) => writeError.code === 11000));
      if (!duplicateOnly) throw error;
    }
  }
}

async function listOptions({ createdBy } = {}) {
  await seedExistingOptions(createdBy);
  return PlatformCourseTaxonomyOption.find()
    .sort({ type: 1, value: 1 })
    .lean();
}

async function createOption({ type, value, createdBy }) {
  const fields = normalizeOption(type, value);
  try {
    return await PlatformCourseTaxonomyOption.create({ ...fields, createdBy });
  } catch (error) {
    if (error.code === 11000) {
      const duplicate = new Error('That course option already exists.');
      duplicate.statusCode = 409;
      throw duplicate;
    }
    throw error;
  }
}

async function setOptionActive(optionId, isActive) {
  if (!mongoose.isValidObjectId(optionId)) {
    const error = new Error('Course option not found.');
    error.statusCode = 404;
    throw error;
  }
  if (typeof isActive !== 'boolean') {
    throw invalidRequest('Choose whether this course option is active.');
  }
  const option = await PlatformCourseTaxonomyOption.findByIdAndUpdate(
    optionId,
    { $set: { isActive } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!option) {
    const error = new Error('Course option not found.');
    error.statusCode = 404;
    throw error;
  }
  return option;
}

module.exports = { createOption, listOptions, normalizeOption, setOptionActive };