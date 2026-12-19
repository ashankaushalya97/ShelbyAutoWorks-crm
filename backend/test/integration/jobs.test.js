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

  test('list defaults to active jobs and filters by vehicle and search', async () => {
    const a = (await open({ client: String(kamal), vehicle: String(hilux) })).body.result;
    const b = (await open({ client: String(nimal), vehicle: String(corolla) })).body.result;
    const c = (await open({ client: String(kamal), vehicle: String(hilux) })).body.result;
    await update(c._id, { status: 'cancelled' });

    const active = await list();
    assert.deepEqual(
      active.body.result.map((j) => j.jobNumber),
      [b.jobNumber, a.jobNumber] // newest first, cancelled hidden
    );

    const all = await list({ status: 'open,cancelled' });
    assert.equal(all.body.result.length, 3);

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
