// Shared by global-setup, global-teardown and scripts/clean.js.
const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');
const db = require('./db');
const { decideRestore } = require('./safety');
const { login, api } = require('./api');

const STATE = process.env.E2E_STATE_DIR || path.join(__dirname, '../.state');
const BASELINE_FILE = path.join(STATE, 'baseline.json');
const RUN_FILE = path.join(STATE, 'run.json');
const AUTH = path.join(__dirname, '../.auth');

// State files hold a password hash and login tokens: owner-only
const writePrivate = (file, data) => fs.writeFileSync(file, data, { mode: 0o600 });

async function withDb(fn) {
  const client = await MongoClient.connect(process.env.E2E_DATABASE);
  try {
    return await fn(client.db()); // the database named in the connection string, like the backend
  } finally {
    await client.close();
  }
}

const readBaseline = () => (fs.existsSync(BASELINE_FILE) ? JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8')) : null);

// Wipe back to the saved baseline — only for the run that wrote both the marker and
// the file, on this database (see safety.decideRestore). Returns false when there was
// nothing of ours to restore.
async function restore(database, { checkLogin = true } = {}) {
  const marker = await db.getMarker(database);
  const baseline = readBaseline();
  const decision = decideRestore({ marker, baseline, dbName: database.databaseName });

  if (decision.action === 'none') return false;
  if (decision.action === 'stale') {
    const aside = path.join(STATE, `baseline.stale-${Date.now()}.json`);
    fs.renameSync(BASELINE_FILE, aside);
    console.warn(`[e2e] ignored a leftover baseline file (no run in progress); moved to ${aside}`);
    return false;
  }
  if (decision.action === 'refuse') throw new Error(`[e2e] NOT wiping: ${decision.reason}`);

  await db.wipeToBaseline(database, baseline.docs);
  const check = await db.verifyBaseline(database, baseline.docs);
  if (!check.ok) throw new Error(`Baseline NOT restored: ${check.problems.join('; ')}`);
  if (checkLogin) {
    const token = await login(process.env.E2E_ADMIN_USER || 'admin', process.env.E2E_ADMIN_PASSWORD);
    await api(token).post('logout').catch(() => {}); // don't leave the check's session behind
  }
  // File first, then marker: a crash in between leaves "marker, no file", which refuses
  fs.rmSync(BASELINE_FILE);
  await db.clearMarker(database);
  fs.rmSync(RUN_FILE, { force: true });
  fs.rmSync(AUTH, { recursive: true, force: true });
  console.log('[e2e] baseline verified — database is back to its starting state');
  return true;
}

const readRun = () => JSON.parse(fs.readFileSync(RUN_FILE, 'utf8'));

module.exports = { STATE, BASELINE_FILE, RUN_FILE, AUTH, withDb, restore, readRun, readBaseline, writePrivate };
