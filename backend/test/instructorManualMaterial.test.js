const assert = require('node:assert/strict');
const test = require('node:test');
const Topic = require('../models/Topic');
const Material = require('../models/Material');
const courseRagService = require('../services/courseRagService');

const originalTopicFindOne = Topic.findOne;
const originalMaterialFindOne = Material.findOne;
const originalMaterialCreate = Material.create;
const originalMaterialFindById = Material.findById;
const originalIndexMaterial = courseRagService.indexMaterial;
const createdMaterials = [];
courseRagService.indexMaterial = async (id) => {
  const material = createdMaterials.find((item) => String(item._id) === String(id));
  material.ragStatus = 'ready';
  return material;
};
const controller = require('../controllers/instructorMaterialsController');

function responseCapture() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('instructors can create typed online documents without a file upload', async (t) => {
  Topic.findOne = async () => ({ _id: '64b000000000000000000003' });
  Material.findOne = () => ({
    sort() { return this; },
    select() { return this; },
    async lean() { return null; },
  });
  Material.create = async (value) => {
    const material = { ...value, _id: '64b000000000000000000004', async save() {} };
    createdMaterials.push(material);
    return material;
  };
  Material.findById = async (id) => createdMaterials.find((item) => String(item._id) === String(id));
  t.after(() => {
    Topic.findOne = originalTopicFindOne;
    Material.findOne = originalMaterialFindOne;
    Material.create = originalMaterialCreate;
    Material.findById = originalMaterialFindById;
    courseRagService.indexMaterial = originalIndexMaterial;
    createdMaterials.length = 0;
  });

  const res = responseCapture();
  await controller.createMaterial({
    user: { role: 'instructor', schoolId: '64b000000000000000000001', _id: '64b000000000000000000002' },
    body: {
      topicId: '64b000000000000000000003',
      kind: 'document',
      title: 'Cell structure notes',
      textContent: 'The cell is the basic unit of life.',
    },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.material.fileUrl, '');
  assert.equal(res.body.material.mimeType, 'text/plain');
  assert.equal(res.body.material.textContent, 'The cell is the basic unit of life.');
  assert.equal(res.body.material.ragStatus, 'ready');
});

test('instructors cannot create empty typed documents', async () => {
  const res = responseCapture();
  await controller.createMaterial({
    user: { role: 'instructor', schoolId: '64b000000000000000000001', _id: '64b000000000000000000002' },
    body: {
      topicId: '64b000000000000000000003',
      kind: 'document',
      title: 'Empty notes',
      textContent: '   ',
    },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /between 1 and 60,000 characters/);
});
