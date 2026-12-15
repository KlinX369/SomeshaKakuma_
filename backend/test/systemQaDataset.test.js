const assert = require('node:assert/strict');
const test = require('node:test');
const { createSystemQaDataset, RECORD_COUNT, ROLES } = require('../test-support/systemQaDataset');

test('builds ten linked synthetic records per selected role and core system entity', async () => {
  const { accountsByRole, entities } = createSystemQaDataset();

  assert.deepEqual(Object.keys(accountsByRole).sort(), [...ROLES].sort());
  for (const role of ROLES) {
    assert.equal(accountsByRole[role].length, RECORD_COUNT, `${role} account count`);
  }
  for (const [entity, records] of Object.entries(entities)) {
    assert.equal(records.length, RECORD_COUNT, `${entity} record count`);
  }

  const allDocuments = new Set([
    ...Object.values(accountsByRole).flat(),
    ...Object.values(entities).flat(),
  ]);
  await Promise.all([...allDocuments].map((document) => document.validate()));

  assert.equal(
    new Set(Object.values(accountsByRole).flat().map((account) => account.email)).size,
    ROLES.length * RECORD_COUNT,
  );
  assert.ok(Object.values(accountsByRole).flat().every((account) => account.email.endsWith('@example.test')));
  assert.ok(entities.platformLessons.every((lesson) => lesson.mimeType === 'application/pdf'));
  assert.ok(entities.generationDrafts.every((draft) => draft.sources[0].mimeType === 'text/csv'));
  assert.ok(entities.schools.every((school, index) => (
    String(school.orgId) === String(accountsByRole['org-admin'][index]._id)
  )));
  assert.ok(entities.students.every((student, index) => (
    String(student.schoolId) === String(entities.schools[index]._id)
      && String(student.classId) === String(entities.classes[index]._id)
      && String(student.streamId) === String(entities.streams[index]._id)
  )));
});
