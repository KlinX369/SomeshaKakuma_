const assert = require('node:assert/strict');
const test = require('node:test');
const Staff = require('../models/Schema');
const Class = require('../models/Class');
const FeeStructure = require('../models/FeeStructure');
const Invoice = require('../models/Invoice');
const controller = require('../controllers/financeModulesController');

test('invoice generation writes student invoices concurrently in bounded batches', async (t) => {
  const originals = {
    classFindOne: Class.findOne,
    staffFind: Staff.find,
    feeStructureFind: FeeStructure.find,
    invoiceUpdateOne: Invoice.updateOne,
  };
  const classId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  const students = Array.from({ length: 26 }, (_, index) => ({
    _id: index.toString(16).padStart(24, '0'),
    streamId: null,
  }));
  let activeWrites = 0;
  let maxActiveWrites = 0;

  Class.findOne = () => ({ select: async () => ({ _id: classId }) });
  Staff.find = () => ({
    select() { return this; },
    lean: async () => students,
  });
  FeeStructure.find = () => ({
    lean: async () => [{
      streamId: null,
      lineItems: [{ category: 'tuition', label: 'Tuition', amount: 100 }],
    }],
  });
  Invoice.updateOne = async (filter) => {
    activeWrites += 1;
    maxActiveWrites = Math.max(maxActiveWrites, activeWrites);
    await new Promise((resolve) => setTimeout(resolve, 2));
    activeWrites -= 1;
    return { upsertedCount: Number.parseInt(String(filter.studentId).slice(-1), 16) % 2 };
  };
  t.after(() => {
    Class.findOne = originals.classFindOne;
    Staff.find = originals.staffFind;
    FeeStructure.find = originals.feeStructureFind;
    Invoice.updateOne = originals.invoiceUpdateOne;
  });

  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await controller.generateInvoices({
    user: { schoolId: 'school-id', _id: 'admin-id' },
    body: { classId, academicYear: '2025', term: 'Term 1' },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.created, 13);
  assert.equal(res.body.existing, 13);
  assert.equal(res.body.totalStudents, 26);
  assert.ok(maxActiveWrites > 1);
  assert.ok(maxActiveWrites <= 25);
});
