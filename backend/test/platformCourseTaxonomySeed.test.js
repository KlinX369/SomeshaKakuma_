const assert = require('node:assert/strict');
const test = require('node:test');
const PlatformCourse = require('../models/PlatformCourse');
const PlatformCourseTaxonomyOption = require('../models/PlatformCourseTaxonomyOption');
const { listOptions } = require('../services/platformCourseTaxonomyService');

test('taxonomy options seed existing labels and default levels without reactivating saved options', async (t) => {
  const originals = {
    distinct: PlatformCourse.distinct,
    bulkWrite: PlatformCourseTaxonomyOption.bulkWrite,
    find: PlatformCourseTaxonomyOption.find,
  };
  const createdBy = 'admin-id';
  const options = new Map([
    ['level:beginner', { type: 'level', value: 'Beginner', normalizedValue: 'beginner', isActive: false }],
  ]);
  let operations = [];
  PlatformCourse.distinct = async (field) => (
    field === 'category' ? [' Science ', '', null, 'Science'] : ['Advanced', ' Foundation ']
  );
  PlatformCourseTaxonomyOption.bulkWrite = async (writes) => {
    operations = writes;
    writes.forEach(({ updateOne }) => {
      const key = `${updateOne.filter.type}:${updateOne.filter.normalizedValue}`;
      if (!options.has(key)) options.set(key, updateOne.update.$setOnInsert);
    });
  };
  PlatformCourseTaxonomyOption.find = () => ({
    sort() { return this; },
    lean: async () => [...options.values()],
  });
  t.after(() => {
    PlatformCourse.distinct = originals.distinct;
    PlatformCourseTaxonomyOption.bulkWrite = originals.bulkWrite;
    PlatformCourseTaxonomyOption.find = originals.find;
  });

  const first = await listOptions({ createdBy });
  const second = await listOptions({ createdBy });

  assert.equal(first.find((option) => option.normalizedValue === 'beginner').isActive, false);
  assert.ok(first.some((option) => option.value === 'Science' && option.createdBy === createdBy));
  assert.ok(first.some((option) => option.value === 'Intermediate'));
  assert.ok(first.some((option) => option.value === 'Advanced'));
  assert.deepEqual(second, first);
  assert.ok(operations.every(({ updateOne }) => updateOne.update.$setOnInsert.createdBy === createdBy));
  assert.ok(operations.every(({ updateOne }) => updateOne.update.$setOnInsert.isActive === true));
});
