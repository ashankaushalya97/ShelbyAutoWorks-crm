// Integration tests for vendor credit bills (outside parts bought for a job).
// Skipped unless TEST_DATABASE is set — see money.test.js for how to run.
require('module-alias/register');
const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const mongoose = require('mongoose');
const { globSync } = require('glob');

const TEST_DATABASE = process.env.TEST_DATABASE;

describe('vendor bills integration', { skip: !TEST_DATABASE && 'TEST_DATABASE not set' }, () => {
  let vendorBills, jobs, expenses, Job, VendorBill;
  const admin = { _id: new mongoose.Types.ObjectId(), role: 'admin' };
  const mechanic = { _id: new mongoose.Types.ObjectId(), role: 'mechanic' };
  let client, vehicle, job;

  const call = (fn, req) =>
    new Promise((resolve, reject) => {
      const res = {
        status(code) {
          this.code = code;
          return this;
        },
        json(body) {
          resolve({ code: this.code, body });
        },
      };
      Promise.resolve(fn({ query: {}, params: {}, body: {}, ...req }, res)).catch(reject);
    });

  const addPart = (body, user = mechanic) =>
    call(vendorBills.create, {
      body: {
        job: String(job._id),
        vendor: 'Lanka Auto Parts',
        description: 'Front brake pads',
        amount: 12500,
        ...body,
      },
      admin: user,
    });
  const byId = (fn, id, user = mechanic, body = {}) =>
    call(fn, { params: { id: String(id) }, body, admin: user });

  before(async () => {
    for (const f of globSync('./src/models/**/*.js')) require(path.resolve(f));
    vendorBills = require('@/controllers/appControllers/vendorBillController');
    jobs = require('@/controllers/appControllers/jobController');
    expenses = require('@/controllers/appControllers/expenseController');
    Job = mongoose.model('Job');
    VendorBill = mongoose.model('VendorBill');
    await mongoose.connect(TEST_DATABASE, { dbName: 'shelby-test-vendorbills' });
  });

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    const db = mongoose.connection.db;
    client = (
      await db.collection('clients').insertOne({
        name: 'Kamal Perera',
        firstName: 'Kamal',
        lastName: 'Perera',
        phone: '0771234567',
        removed: false,
        enabled: true,
      })
    ).insertedId;
    vehicle = (
      await db.collection('vehicles').insertOne({
        customer: client,
        make: 'Toyota',
        model: 'Hilux',
        licensePlate: 'CAB-1234',
        removed: false,
        enabled: true,
      })
    ).insertedId;
    job = await Job.create({
      jobNumber: 'JOB-202612-001',
      client,
      vehicle,
      status: 'open',
      services: [{ name: 'Brake service', price: 4500 }],
    });
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  test('add to an open job', async () => {
    const r = await addPart({ reference: 'LAP-5521' });
    assert.equal(r.code, 200);
    const saved = await VendorBill.findById(r.body.result._id).lean();
    assert.equal(saved.status, 'unsettled');
    assert.equal(saved.amount, 12500);
    assert.equal(saved.reference, 'LAP-5521');
    assert.equal(String(saved.createdBy), String(mechanic._id));
    assert.ok(saved.billDate);
  });

  test('invalid parts are refused', async () => {
    assert.equal((await addPart({ amount: 0 })).code, 400);
    assert.equal((await addPart({ vendor: '' })).code, 400);
    assert.equal((await addPart({ job: String(new mongoose.Types.ObjectId()) })).code, 404);
  });

  test('no changes once job is billed', async () => {
    const part = (await addPart()).body.result;
    await Job.updateOne({ _id: job._id }, { status: 'billed' });

    for (const r of [
      await addPart(),
      await byId(vendorBills.update, part._id, mechanic, { amount: 1 }),
      await byId(vendorBills.delete, part._id, admin),
    ]) {
      assert.equal(r.code, 400);
      assert.equal(r.body.message, 'This job is already billed.');
    }
    assert.equal((await VendorBill.findById(part._id).lean()).amount, 12500);
  });

  test('no parts on a cancelled job', async () => {
    await Job.updateOne({ _id: job._id }, { status: 'cancelled' });
    const r = await addPart();
    assert.equal(r.code, 400);
    assert.equal(r.body.message, 'This job is cancelled.');
  });

  test('update cannot change the settled status', async () => {
    const part = (await addPart()).body.result;
    const r = await byId(vendorBills.update, part._id, mechanic, {
      amount: 13000,
      status: 'settled',
    });
    assert.equal(r.code, 200);
    const saved = await VendorBill.findById(part._id).lean();
    assert.equal(saved.amount, 13000);
    assert.equal(saved.status, 'unsettled');
  });

  test('settle records who and when', async () => {
    const part = (await addPart()).body.result;
    const r = await byId(vendorBills.settle, part._id, mechanic);
    assert.equal(r.code, 200);
    const saved = await VendorBill.findById(part._id).lean();
    assert.equal(saved.status, 'settled');
    assert.ok(saved.settledAt);
    assert.equal(String(saved.settledBy), String(mechanic._id));
  });

  test('settle still works after the job is billed', async () => {
    const part = (await addPart()).body.result;
    await Job.updateOne({ _id: job._id }, { status: 'billed' });
    assert.equal((await byId(vendorBills.settle, part._id)).code, 200);
  });

  test('unsettle clears settledAt and settledBy', async () => {
    const part = (await addPart()).body.result;
    await byId(vendorBills.settle, part._id);
    assert.equal((await byId(vendorBills.unsettle, part._id, admin)).code, 200);
    const saved = await VendorBill.findById(part._id).lean();
    assert.equal(saved.status, 'unsettled');
    assert.equal(saved.settledAt, null);
    assert.equal(saved.settledBy, null);
  });

  test('list defaults to unsettled and shows job, vehicle, customer and customerPaid', async () => {
    const a = (await addPart({ description: 'Pads' })).body.result;
    const b = (await addPart({ description: 'Disc', vendor: 'Kandy Motors' })).body.result;
    await byId(vendorBills.settle, b._id);

    const unsettled = (await call(vendorBills.list, { admin })).body.result;
    assert.deepEqual(
      unsettled.map((v) => v.description),
      ['Pads']
    );
    assert.equal(unsettled[0].job.jobNumber, 'JOB-202612-001');
    assert.equal(unsettled[0].job.vehicle.licensePlate, 'CAB-1234');
    assert.equal(unsettled[0].job.client.name, 'Kamal Perera');
    assert.equal(unsettled[0].customerPaid, false);

    const all = (await call(vendorBills.list, { query: { status: 'all' }, admin })).body.result;
    assert.equal(all.length, 2);
    const byVendor = (
      await call(vendorBills.list, { query: { status: 'all', vendor: 'Kandy Motors' }, admin })
    ).body.result;
    assert.deepEqual(
      byVendor.map((v) => v._id),
      [String(b._id)]
    );

    // Once the job is billed and the customer has paid, the row says so
    const invoice = await mongoose.connection.db
      .collection('invoices')
      .insertOne({ paymentStatus: 'paid', removed: false });
    await Job.updateOne({ _id: job._id }, { status: 'billed', invoice: invoice.insertedId });
    const after = (await call(vendorBills.list, { admin })).body.result;
    assert.equal(after[0]._id, String(a._id));
    assert.equal(after[0].customerPaid, true);
  });

  test('list filters by billDate range', async () => {
    await addPart({ description: 'Old', billDate: '2026-01-10' });
    await addPart({ description: 'New', billDate: '2026-03-10' });
    const r = (
      await call(vendorBills.list, { query: { from: '2026-03-01', to: '2026-03-31' }, admin })
    ).body.result;
    assert.deepEqual(
      r.map((v) => v.description),
      ['New']
    );
  });

  test('summary per vendor', async () => {
    await addPart({ vendor: 'Lanka Auto Parts', amount: 12500 });
    await addPart({ vendor: 'Lanka Auto Parts', amount: 2500 });
    const k = (await addPart({ vendor: 'Kandy Motors', amount: 4000 })).body.result;
    await addPart({ vendor: 'Kandy Motors', amount: 1000 });
    await byId(vendorBills.settle, k._id);

    const r = (await call(vendorBills.summary, { admin })).body.result;
    assert.equal(r.unsettledTotal, 16000);
    assert.deepEqual(r.byVendor, [
      { vendor: 'Lanka Auto Parts', unsettledTotal: 15000, count: 2 },
      { vendor: 'Kandy Motors', unsettledTotal: 1000, count: 1 },
    ]);
  });

  test('vendors lists distinct names for autocomplete', async () => {
    await addPart({ vendor: 'Lanka Auto Parts' });
    await addPart({ vendor: 'Lanka Auto Parts' });
    await addPart({ vendor: 'Kandy Motors' });
    const r = (await call(vendorBills.vendors, { admin })).body.result;
    assert.deepEqual(r, ['Kandy Motors', 'Lanka Auto Parts']);
  });

  test('never appears in expense list or summary', async () => {
    const month = new Date().toISOString().slice(0, 7);
    await addPart({ amount: 99999 });
    const list = (await call(expenses.list, { query: { month } })).body;
    const summary = (await call(expenses.summary, { query: { month } })).body.result;
    assert.equal(list.result.length, 0);
    assert.deepEqual(summary, { total: 0, count: 0 });
  });

  // Moved here from Task 2 (pre-flight ruling): these need vendor bills to exist
  test('job totals include outside parts and what is still unsettled', async () => {
    await addPart({ amount: 12500 });
    const s = (await addPart({ amount: 2000 })).body.result;
    await byId(vendorBills.settle, s._id);

    const listed = (await call(jobs.list, { admin })).body.result[0];
    assert.equal(listed.servicesTotal, 4500);
    assert.equal(listed.partsTotal, 14500);
    assert.equal(listed.unsettledTotal, 12500);

    const read = (await byId(jobs.read, job._id, admin)).body.result;
    assert.equal(read.partsTotal, 14500);
    assert.equal(read.unsettledTotal, 12500);
    assert.deepEqual(
      read.vendorBills.map((v) => v.amount),
      [12500, 2000]
    );
  });

  test('a job with outside parts cannot be deleted', async () => {
    const part = (await addPart()).body.result;
    const r = await byId(jobs.delete, job._id, admin);
    assert.equal(r.code, 400);
    assert.equal(r.body.message, 'Remove the outside parts from this job before deleting it.');

    await byId(vendorBills.delete, part._id, admin);
    assert.equal((await byId(jobs.delete, job._id, admin)).code, 200);
  });

  test('cancel refused when vendor bills exist', async () => {
    const part = (await addPart()).body.result;
    const r = await byId(jobs.update, job._id, mechanic, { status: 'cancelled' });
    assert.equal(r.code, 400);
    assert.equal(r.body.message, 'Remove the outside parts from this job before cancelling it.');

    await byId(vendorBills.delete, part._id, admin);
    assert.equal((await byId(jobs.update, job._id, mechanic, { status: 'cancelled' })).code, 200);
  });
});
