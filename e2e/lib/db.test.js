// Tests for the baseline/wipe code, against a throwaway LOCAL mongod — never Atlas.
//   TEST_DATABASE=mongodb://127.0.0.1:27099 npm run test:db
const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { execFileSync } = require('child_process');
const { MongoClient, ObjectId } = require('mongodb');
const {
  BASELINE_COLLECTIONS,
  WIPED_COLLECTIONS,
  preflight,
  snapshot,
  wipeToBaseline,
  verifyBaseline,
  setMarker,
  clearMarker,
  hasMarker,
} = require('./db');

const TEST_DATABASE = process.env.TEST_DATABASE;

describe('e2e baseline and wipe', { skip: !TEST_DATABASE && 'TEST_DATABASE not set' }, () => {
  let client, db;

  before(async () => {
    const url = new URL(TEST_DATABASE);
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) {
      throw new Error('db.test.js only runs against a local mongod');
    }
    client = await MongoClient.connect(TEST_DATABASE);
    db = client.db('shelby-e2e-dbtest');
  });

  after(async () => {
    await db.dropDatabase();
    await client.close();
  });

  const adminId = new ObjectId();
  beforeEach(async () => {
    await db.dropDatabase();
    await db.collection('admins').insertOne({ _id: adminId, email: 'admin', name: 'Admin', role: 'admin' });
    await db.collection('adminpasswords').insertOne({ user: adminId, salt: 's', password: 'h' });
    await db.collection('paymentmodes').insertMany([
      { name: 'Pay by cash', isDefault: true, removed: false },
      { name: 'Pay by bank transfer', isDefault: false, removed: false },
    ]);
    await db.collection('taxes').insertOne({ taxName: 'Tax 0%', taxValue: 0 });
    await db.collection('settings').insertMany([
      { settingKey: 'last_invoice_number', settingValue: 0 },
      { settingKey: 'last_quote_number', settingValue: 0 },
      { settingKey: 'company_name', settingValue: 'Shelby Auto Works' },
    ]);
  });

  const count = (name) => db.collection(name).countDocuments();

  test('preflight passes on a bare baseline', async () => {
    assert.deepEqual(await preflight(db), { ok: true, problems: [] });
  });

  test('preflight refuses when a customer exists, and leaves it alone', async () => {
    await db.collection('clients').insertOne({ name: 'Real customer' });
    const r = await preflight(db);
    assert.equal(r.ok, false);
    assert.match(r.problems[0], /1 clients/);
    assert.equal(await count('clients'), 1);
  });

  test('preflight refuses a second user', async () => {
    await db.collection('admins').insertOne({ email: 'nimal@example.com', role: 'mechanic' });
    const r = await preflight(db);
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p) => /users other than admin/.test(p)), r.problems.join('; '));
  });

  test('preflight counts soft-deleted rows as data', async () => {
    await db.collection('clients').insertOne({ name: 'Old', removed: true });
    assert.equal((await preflight(db)).ok, false);
  });

  test('preflight refuses an unknown collection', async () => {
    await db.collection('mystery').insertOne({ a: 1 });
    const r = await preflight(db);
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p) => /unknown collection mystery/.test(p)), r.problems.join('; '));
  });

  test('wipe removes test data and restores the baseline', async () => {
    const baseline = JSON.parse(JSON.stringify(await snapshot(db))); // survives the JSON file
    for (const name of WIPED_COLLECTIONS) await db.collection(name).insertOne({ e2e: true, removed: name === 'jobs' });
    await db.collection('admins').insertOne({ email: 'e2e-mechanic', role: 'mechanic' });
    await db.collection('adminpasswords').insertOne({ user: new ObjectId(), salt: 'x', password: 'y' });
    await db.collection('paymentmodes').insertOne({ name: 'E2E card', isDefault: false });
    await db.collection('paymentmodes').updateMany({}, { $set: { isDefault: false } });
    await db.collection('paymentmodes').updateOne({ name: 'Pay by bank transfer' }, { $set: { isDefault: true } });
    await db.collection('taxes').insertOne({ taxName: 'E2E 5%', taxValue: 5 });
    await db.collection('admins').updateOne({ _id: adminId }, { $set: { name: 'E2E Admin' } });
    await db.collection('settings').updateOne({ settingKey: 'last_invoice_number' }, { $set: { settingValue: 5 } });

    await wipeToBaseline(db, baseline);

    for (const name of WIPED_COLLECTIONS) assert.equal(await count(name), 0, name);
    assert.equal(await count('admins'), 1);
    assert.equal(await count('adminpasswords'), 1);
    assert.equal(await count('paymentmodes'), 2);
    assert.equal(await count('taxes'), 1);
    assert.equal((await db.collection('admins').findOne({ _id: adminId })).name, 'Admin');
    const counter = await db.collection('settings').findOne({ settingKey: 'last_invoice_number' });
    assert.equal(counter.settingValue, 0);
    assert.equal((await db.collection('paymentmodes').findOne({ isDefault: true })).name, 'Pay by cash');
    assert.deepEqual(await preflight(db), { ok: true, problems: [] });
  });

  test('wipe never touches a collection outside the two lists', async () => {
    const baseline = await snapshot(db);
    await db.collection('other').insertOne({ keep: true });
    await wipeToBaseline(db, baseline);
    assert.equal(await count('other'), 1);
  });

  test('crash recovery: a later run restores from the saved baseline', async () => {
    const saved = JSON.stringify(await snapshot(db));
    await setMarker(db);
    await db.collection('clients').insertOne({ name: 'E2E Customer' });
    await db.collection('settings').updateOne({ settingKey: 'last_quote_number' }, { $set: { settingValue: 3 } });

    // the run dies here; the next run starts
    assert.equal(await hasMarker(db), true);
    await wipeToBaseline(db, JSON.parse(saved));
    await clearMarker(db);

    assert.equal(await hasMarker(db), false);
    assert.deepEqual(await preflight(db), { ok: true, problems: [] });
    const q = await db.collection('settings').findOne({ settingKey: 'last_quote_number' });
    assert.equal(q.settingValue, 0);
  });

  test('verifyBaseline reports a setting whose value was not restored', async () => {
    const baseline = await snapshot(db);
    await db.collection('settings').updateOne({ settingKey: 'last_invoice_number' }, { $set: { settingValue: 7 } });
    const r = await verifyBaseline(db, baseline);
    assert.equal(r.ok, false);
    assert.match(r.problems.join('; '), /last_invoice_number/);
  });

  test('verifyBaseline reports a leftover doc', async () => {
    const baseline = await snapshot(db);
    assert.deepEqual(await verifyBaseline(db, baseline), { ok: true, problems: [] });
    await db.collection('vehicles').insertOne({ number: 'E2E-0001' });
    const r = await verifyBaseline(db, baseline);
    assert.equal(r.ok, false);
    assert.match(r.problems.join('; '), /vehicles/);
  });
});

test("the two lists name exactly the backend models' collections", () => {
  // Ask the backend itself, so a new model fails here until it is listed
  const backend = path.join(__dirname, '../../backend');
  const out = execFileSync(
    process.execPath,
    [
      '-e',
      `require('module-alias/register');const path=require('path');const {globSync}=require('glob');
       const m=require('mongoose');for(const f of globSync('./src/models/**/*.js'))require(path.resolve(f));
       console.log(JSON.stringify(m.modelNames().map((n)=>m.model(n).collection.collectionName)))`,
    ],
    { cwd: backend, encoding: 'utf8' }
  );
  assert.deepEqual(
    JSON.parse(out).sort(),
    [...BASELINE_COLLECTIONS, ...WIPED_COLLECTIONS].sort()
  );
});
