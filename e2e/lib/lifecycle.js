// Shared by global-setup, global-teardown and scripts/clean.js.
const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');
const db = require('./db');
const { login } = require('./api');

const STATE = path.join(__dirname, '../.state');
const BASELINE_FILE = path.join(STATE, 'baseline.json');
const RUN_FILE = path.join(STATE, 'run.json');
const AUTH = path.join(__dirname, '../.auth');

async function withDb(fn) {
  const client = await MongoClient.connect(process.env.E2E_DATABASE);
  try {
    return await fn(client.db()); // the database named in the connection string, like the backend
  } finally {
    await client.close();
  }
}

// Wipe back to the saved baseline, check it, check admin can still log in, clear the marker.
// Returns false when there is nothing to restore.
async function restore(database) {
  if (!fs.existsSync(BASELINE_FILE)) {
    if (await db.hasMarker(database)) {
      throw new Error(`A run was interrupted but ${BASELINE_FILE} is missing — restore by hand`);
    }
    return false;
  }
  const baseline = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8'));
  await db.wipeToBaseline(database, baseline);
  const check = await db.verifyBaseline(database, baseline);
  if (!check.ok) throw new Error(`Baseline NOT restored: ${check.problems.join('; ')}`);
  await login(process.env.E2E_ADMIN_USER || 'admin', process.env.E2E_ADMIN_PASSWORD);
  await db.clearMarker(database);
  fs.rmSync(BASELINE_FILE);
  fs.rmSync(RUN_FILE, { force: true });
  console.log('[e2e] baseline verified — database is back to its starting state');
  return true;
}

const readRun = () => JSON.parse(fs.readFileSync(RUN_FILE, 'utf8'));

module.exports = { STATE, BASELINE_FILE, RUN_FILE, AUTH, withDb, restore, readRun };
