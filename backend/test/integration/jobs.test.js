// Integration tests for jobs (and, from Task 3/4, vendor bills on jobs and billing).
// Skipped unless TEST_DATABASE is set — see money.test.js for how to run.
require('module-alias/register');
const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const mongoose = require('mongoose');
const { globSync } = require('glob');

const TEST_DATABASE = process.env.TEST_DATABASE;

describe('jobs integration', { skip: !TEST_DATABASE && 'TEST_DATABASE not set' }, () => {
  let jobs, Job;
  const admin = { _id: new mongoose.Types.ObjectId(), role: 'admin' };
  const mechanic = { _id: new mongoose.Types.ObjectId(), role: 'mechanic' };
  let kamal, nimal, hilux, corolla;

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

  const open = (body, user = mechanic) => call(jobs.create, { body, admin: user });
  const update = (id, body, user = mechanic) =>
    call(jobs.update, { params: { id: String(id) }, body, admin: user });
  const list = (query = {}) => call(jobs.list, { query, admin });

  before(async () => {
    for (const f of globSync('./src/models/**/*.js')) require(path.resolve(f));
    jobs = require('@/controllers/appControllers/jobController');
    Job = mongoose.model('Job');
    // Own database per file — test files run in parallel and each drops its database
    await mongoose.connect(TEST_DATABASE, { dbName: 'shelby-test-jobs' });
  });

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    const db = mongoose.connection.db;
    const client = async (name) =>
      (
        await db.collection('clients').insertOne({
          name,
          firstName: name,
          lastName: 'Test',
          phone: '0771234567',
          removed: false,
          enabled: true,
        })
      ).insertedId;
    const vehicle = async (customer, make, licensePlate) =>
      (
        await db.collection('vehicles').insertOne({
          customer,
          make,
          model: 'X',
          licensePlate,
          removed: false,
          enabled: true,
        })
      ).insertedId;
    kamal = await client('Kamal Perera');
    nimal = await client('Nimal Silva');
    hilux = await vehicle(kamal, 'Toyota', 'CAB-1234');
    corolla = await vehicle(nimal, 'Toyota', 'KX-9876');
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  test('open a job', async () => {
    const r = await open({
      client: String(kamal),
      vehicle: String(hilux),
      mileage: 84200,
      complaint: 'Grinding noise when braking',
      services: [{ name: 'Brake service', price: 4500 }],
    });
    assert.equal(r.code, 200);
    const job = await Job.findById(r.body.result._id).lean();
    assert.match(job.jobNumber, /^JOB-\d{6}-001$/);
    assert.equal(job.status, 'open');
    assert.equal(String(job.createdBy), String(mechanic._id));
    assert.equal(job.mileage, 84200);
    assert.deepEqual(
      job.services.map((s) => [s.name, s.quantity, s.price]),
      [['Brake service', 1, 4500]]
    );

    const second = await open({ client: String(nimal), vehicle: String(corolla) });
    assert.match(second.body.result.jobNumber, /-002$/);
  });

  test("a customer's vehicles: lists theirs; a bad customer id is just empty, not a 500", async () => {
    const vehicles = require('@/controllers/appControllers/vehicleController');
    const listAll = (client) => call(vehicles.listAll, { query: { client } });

    const mine = await listAll(String(kamal));
    assert.deepEqual(
      mine.body.result.map((v) => String(v._id)),
      [String(hilux)]
    );
    const typed = await listAll('test');
    assert.equal(typed.body.success, false);
    assert.deepEqual(typed.body.result, []);
  });

  test('vehicle must belong to client', async () => {
    const r = await open({ client: String(kamal), vehicle: String(corolla) });
    assert.equal(r.code, 400);
    assert.equal(r.body.message, 'This vehicle belongs to a different customer.');
  });

  test('invalid input is refused', async () => {
    assert.equal((await open({ client: String(kamal) })).code, 400);
    assert.equal(
      (await open({ client: String(kamal), vehicle: String(hilux), mileage: -5 })).code,
      400
    );
    assert.equal(
      (
        await open({
          client: String(kamal),
          vehicle: String(hilux),
          services: [{ name: 'x', price: -1 }],
        })
      ).code,
      400
    );
  });

  test('status flow and completedAt', async () => {
    const { body } = await open({ client: String(kamal), vehicle: String(hilux) });
    const id = body.result._id;

    assert.equal((await update(id, { status: 'waiting_parts' })).code, 200);
    const done = await update(id, { status: 'completed' });
    assert.equal(done.code, 200);
    assert.ok(done.body.result.completedAt);

    const reopened = await update(id, { status: 'open' });
    assert.equal(reopened.code, 200);
    assert.equal(reopened.body.result.completedAt, null);

    const bad = await update(id, { status: 'billed' });
    assert.equal(bad.code, 400);
  });

  test('services can be edited while the job is open', async () => {
    const { body } = await open({ client: String(kamal), vehicle: String(hilux) });
    const r = await update(body.result._id, {
      services: [
        { name: 'Brake service', price: 4500 },
        { name: 'Wheel alignment', quantity: 1, price: 2000 },
      ],
      notes: 'Customer waiting',
    });
    assert.equal(r.code, 200);
    assert.equal(r.body.result.services.length, 2);
    assert.equal(r.body.result.notes, 'Customer waiting');
  });

  test('cannot change a billed or cancelled job', async () => {
    const { body } = await open({ client: String(kamal), vehicle: String(hilux) });
    await update(body.result._id, { status: 'cancelled' });
    const r = await update(body.result._id, { notes: 'too late' });
    assert.equal(r.code, 400);
    assert.equal(r.body.message, 'This job is cancelled and can no longer be changed.');

    const billed = await Job.create({
      jobNumber: 'JOB-202612-050',
      client: kamal,
      vehicle: hilux,
      status: 'billed',
    });
    const r2 = await update(billed._id, { notes: 'too late' });
    assert.equal(r2.code, 400);
    assert.equal(r2.body.message, 'This job is billed and can no longer be changed.');
  });

  test("billed job can't be deleted", async () => {
    const billed = await Job.create({
      jobNumber: 'JOB-202612-051',
      client: kamal,
      vehicle: hilux,
      status: 'billed',
    });
    const r = await call(jobs.delete, { params: { id: String(billed._id) }, admin });
    assert.equal(r.code, 400);
    assert.equal(r.body.message, "A billed job can't be deleted.");

    const { body } = await open({ client: String(kamal), vehicle: String(hilux) });
    const ok = await call(jobs.delete, { params: { id: String(body.result._id) }, admin });
    assert.equal(ok.code, 200);
  });

  test('list shows all jobs newest first by default; filters by status, vehicle and search', async () => {
    const a = (await open({ client: String(kamal), vehicle: String(hilux) })).body.result;
    const b = (await open({ client: String(nimal), vehicle: String(corolla) })).body.result;
    const c = (await open({ client: String(kamal), vehicle: String(hilux) })).body.result;
    await update(c._id, { status: 'cancelled' });

    const all = await list();
    assert.deepEqual(
      all.body.result.map((j) => j.jobNumber),
      [c.jobNumber, b.jobNumber, a.jobNumber] // newest first, every status
    );

    const openOnly = await list({ status: 'open' });
    assert.deepEqual(
      openOnly.body.result.map((j) => j.jobNumber),
      [b.jobNumber, a.jobNumber]
    );

    const byVehicle = await list({ vehicle: String(corolla) });
    assert.deepEqual(
      byVehicle.body.result.map((j) => j.jobNumber),
      [b.jobNumber]
    );

    for (const q of ['cab-12', 'Kamal', a.jobNumber]) {
      const found = await list({ q });
      assert.ok(
        found.body.result.some((j) => j.jobNumber === a.jobNumber),
        `search "${q}"`
      );
      assert.ok(!found.body.result.some((j) => j.jobNumber === b.jobNumber), `search "${q}"`);
    }
    assert.equal((await list({ q: '(' })).code, 200); // regex characters are escaped
  });

  describe('create bill', () => {
    const bill = (id, user = mechanic) =>
      call(jobs.bill, { params: { id: String(id) }, admin: user });

    const completedJob = async () => {
      const { body } = await open({
        client: String(kamal),
        vehicle: String(hilux),
        complaint: 'Grinding noise',
        notes: 'Check brakes next visit',
        services: [
          { name: 'Brake service', price: 4500 },
          { name: 'Oil change', quantity: 2, price: 2500, description: '5W-30' },
        ],
      });
      const id = body.result._id;
      const VendorBill = mongoose.model('VendorBill');
      await VendorBill.create([
        { job: id, vendor: 'Lanka Auto Parts', description: 'Front brake pads', amount: 12500 },
        { job: id, vendor: 'Kandy Motors', description: 'Oil filter', amount: 1800 },
        { job: id, vendor: 'Kandy Motors', description: 'Wrong part', amount: 999, removed: true },
      ]);
      await update(id, { status: 'completed' });
      return id;
    };

    test('bill lines are the services only — outside parts stay off the bill', async () => {
      const id = await completedJob();
      const r = await bill(id);
      assert.equal(r.code, 200);
      const invoice = await mongoose.model('Invoice').findById(r.body.result._id).lean();
      assert.deepEqual(
        invoice.items.map((i) => [i.kind, i.itemName, i.quantity, i.price, i.total]),
        [
          ['service', 'Brake service', 1, 4500, 4500],
          ['service', 'Oil change', 2, 2500, 5000],
        ]
      );
      assert.equal(invoice.items[1].description, '5W-30');
      assert.equal(invoice.total, 9500);
      assert.equal(invoice.partsTotal, 0);
      assert.equal(invoice.status, 'pending');
      assert.equal(invoice.paymentStatus, 'unpaid');
      assert.equal(invoice.taxRate, 0);
      assert.equal(invoice.notes, 'Check brakes next visit');
      assert.equal(String(invoice.client), String(kamal));
      assert.equal(String(invoice.vehicle), String(hilux));
      assert.equal(String(invoice.job), String(id));
      assert.match(invoice.invoiceNumber, /^INV-\d{6}-\d{3}$/);
      assert.equal(String(invoice.createdBy), String(mechanic._id));
      const days = (invoice.expiredDate - invoice.date) / 86400000;
      assert.equal(Math.round(days), 30);
    });

    test('job becomes billed and links the invoice', async () => {
      const id = await completedJob();
      const r = await bill(id);
      const job = await Job.findById(id).lean();
      assert.equal(job.status, 'billed');
      assert.equal(String(job.invoice), String(r.body.result._id));
    });

    test('only completed jobs can be billed', async () => {
      const { body } = await open({ client: String(kamal), vehicle: String(hilux) });
      const r = await bill(body.result._id);
      assert.equal(r.code, 400);
      assert.equal(r.body.message, 'Mark the job completed before creating its bill.');
      assert.equal((await bill(new mongoose.Types.ObjectId())).code, 404);
    });

    test('a billed job cannot be billed again', async () => {
      const id = await completedJob();
      await bill(id);
      const again = await bill(id);
      assert.equal(again.code, 409);
      assert.equal(again.body.message, 'This job has already been billed.');
    });

    test('concurrent bill requests create one invoice', async () => {
      const id = await completedJob();
      const results = await Promise.all([bill(id), bill(id), bill(id)]);
      assert.deepEqual(results.map((r) => r.code).sort(), [200, 409, 409]);
      assert.equal(await mongoose.model('Invoice').countDocuments({ job: id }), 1);
    });

    test('deleting the bill releases the job so it can be billed again', async () => {
      const id = await completedJob();
      const first = (await bill(id)).body.result;
      const remove = require('@/controllers/appControllers/invoiceController').delete;
      assert.equal((await call(remove, { params: { id: String(first._id) }, admin })).code, 200);

      const job = await Job.findById(id).lean();
      assert.equal(job.status, 'completed');
      assert.equal(job.invoice, null);

      const second = await bill(id);
      assert.equal(second.code, 200);
      assert.notEqual(String(second.body.result._id), String(first._id));
    });

    test('outside parts are still tracked on the job after billing', async () => {
      const id = await completedJob();
      await bill(id);
      const read = (await call(jobs.read, { params: { id: String(id) }, admin })).body.result;
      assert.equal(read.partsTotal, 14300);
      assert.equal(read.unsettledTotal, 14300);
    });

    test('a job with no services cannot be billed', async () => {
      const { body } = await open({ client: String(kamal), vehicle: String(hilux) });
      await update(body.result._id, { status: 'completed' });
      const r = await bill(body.result._id);
      assert.equal(r.code, 400);
      assert.equal(r.body.message, 'Add at least one service before creating the bill.');
      assert.equal((await Job.findById(body.result._id).lean()).status, 'completed');
    });
  });

  test('services total on list and read', async () => {
    const { body } = await open({
      client: String(kamal),
      vehicle: String(hilux),
      services: [
        { name: 'Brake service', price: 4500 },
        { name: 'Oil change', quantity: 2, price: 2500 },
      ],
    });
    const listed = (await list()).body.result[0];
    assert.equal(listed.servicesTotal, 9500);

    const read = await call(jobs.read, { params: { id: String(body.result._id) }, admin });
    assert.equal(read.code, 200);
    assert.equal(read.body.result.servicesTotal, 9500);
    assert.equal(read.body.result.vehicle.licensePlate, 'CAB-1234');
  });
});
