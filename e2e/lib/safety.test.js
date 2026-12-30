// The rules that decide whether a run may wipe the database. Pure functions, plus
// restore() against a throwaway LOCAL mongod (TEST_DATABASE) — never Atlas.
const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { MongoClient } = require('mongodb');
const { decideRestore, decideRecovery } = require('./safety');

const base = (over = {}) => ({ runId: 'r1', db: 'shelby', ...over });
const marker = (over = {}) => ({ runId: 'r1', at: new Date(), host: 'mac', pid: 111, ...over });

describe('decideRestore — may teardown/clean wipe?', () => {
  test('nothing to do without a marker or a baseline', () => {
    assert.equal(decideRestore({ marker: null, baseline: null, dbName: 'shelby' }).action, 'none');
  });
  test('a baseline with no marker is stale: set aside, never applied', () => {
    assert.equal(decideRestore({ marker: null, baseline: base(), dbName: 'shelby' }).action, 'stale');
  });
  test('a marker with no baseline is refused', () => {
    assert.equal(decideRestore({ marker: marker(), baseline: null, dbName: 'shelby' }).action, 'refuse');
  });
  test('a baseline from another run is refused', () => {
    const d = decideRestore({ marker: marker({ runId: 'r2' }), baseline: base(), dbName: 'shelby' });
    assert.equal(d.action, 'refuse');
    assert.match(d.reason, /another run/);
  });
  test('a baseline from another database is refused', () => {
    const d = decideRestore({ marker: marker(), baseline: base({ db: 'e2e-rehearsal' }), dbName: 'shelby' });
    assert.equal(d.action, 'refuse');
    assert.match(d.reason, /e2e-rehearsal/);
  });
  test('the same run on the same database restores', () => {
    assert.equal(decideRestore({ marker: marker(), baseline: base(), dbName: 'shelby' }).action, 'restore');
  });
});

describe('decideRecovery — a marker found when a run starts', () => {
  const now = new Date('2026-12-30T12:00:00Z');
  const alive = () => true;
  const dead = () => false;
  test('a recent crashed run on this machine is recovered', () => {
    const m = marker({ at: new Date('2026-12-30T11:30:00Z') });
    assert.equal(decideRecovery({ marker: m, now, host: 'mac', isAlive: dead }).action, 'recover');
  });
  test('a run still going on this machine is not touched', () => {
    const m = marker({ at: new Date('2026-12-30T11:59:00Z') });
    assert.equal(decideRecovery({ marker: m, now, host: 'mac', isAlive: alive }).action, 'refuse');
  });
  test('a run from another machine is not touched', () => {
    const m = marker({ host: 'other-pc', at: new Date('2026-12-30T11:59:00Z') });
    assert.equal(decideRecovery({ marker: m, now, host: 'mac', isAlive: dead }).action, 'refuse');
  });
  test('an old marker is not auto-recovered: the site may hold real data by now', () => {
    const m = marker({ at: new Date('2026-12-30T08:00:00Z') });
    const d = decideRecovery({ marker: m, now, host: 'mac', isAlive: dead });
    assert.equal(d.action, 'refuse');
    assert.match(d.reason, /npm run clean/);
  });
});

describe('restore() against a local DB', { skip: !process.env.TEST_DATABASE && 'TEST_DATABASE not set' }, () => {
  let client, db, dir, lifecycle, dbmod;
  before(async () => {
    if (!['127.0.0.1', 'localhost'].includes(new URL(process.env.TEST_DATABASE).hostname)) {
      throw new Error('safety.test.js only runs against a local mongod');
    }
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-state-'));
    process.env.E2E_STATE_DIR = dir;
    lifecycle = require('./lifecycle');
    dbmod = require('./db');
    client = await MongoClient.connect(process.env.TEST_DATABASE);
    db = client.db('shelby-e2e-safetytest');
  });
  after(async () => {
    await db.dropDatabase();
    await client.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  beforeEach(async () => {
    await db.dropDatabase();
    for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f), { recursive: true });
    await db.collection('admins').insertOne({ email: 'admin', name: 'Admin' });
    await db.collection('settings').insertOne({ settingKey: 'last_invoice_number', settingValue: 0 });
  });

  test('a stale baseline (no marker) never wipes real data', async () => {
    fs.writeFileSync(lifecycle.BASELINE_FILE, JSON.stringify({ runId: 'old', db: db.databaseName, docs: await dbmod.snapshot(db) }));
    await db.collection('clients').insertOne({ firstName: 'Real' });
    assert.equal(await lifecycle.restore(db, { checkLogin: false }), false);
    assert.equal(await db.collection('clients').countDocuments(), 1);
    assert.equal(fs.existsSync(lifecycle.BASELINE_FILE), false, 'stale file set aside');
    assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('baseline.stale-')));
  });

  test("a baseline from another run is refused and nothing is wiped", async () => {
    fs.writeFileSync(lifecycle.BASELINE_FILE, JSON.stringify({ runId: 'old', db: db.databaseName, docs: await dbmod.snapshot(db) }));
    await dbmod.setMarker(db, { runId: 'new', host: 'x', pid: 1 });
    await db.collection('clients').insertOne({ firstName: 'Real' });
    await assert.rejects(lifecycle.restore(db, { checkLogin: false }), /another run/);
    assert.equal(await db.collection('clients').countDocuments(), 1);
  });

  test('the matching run is restored; file removed, then the marker cleared', async () => {
    fs.writeFileSync(lifecycle.BASELINE_FILE, JSON.stringify({ runId: 'r9', db: db.databaseName, docs: await dbmod.snapshot(db) }));
    await dbmod.setMarker(db, { runId: 'r9', host: 'x', pid: 1 });
    await db.collection('clients').insertOne({ firstName: 'E2E' });
    assert.equal(await lifecycle.restore(db, { checkLogin: false }), true);
    assert.equal(await db.collection('clients').countDocuments(), 0);
    assert.equal(await dbmod.getMarker(db), null);
    assert.equal(fs.existsSync(lifecycle.BASELINE_FILE), false);
  });
});
