// Spec §6 steps 1–5: recover from a crashed run, refuse real data, snapshot the
// baseline, create the shared run data and log both roles in through the UI.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require('@playwright/test');
const os = require('os');
const db = require('./lib/db');
const { api, login, warmUp } = require('./lib/api');
const { decideRecovery, isAlive } = require('./lib/safety');
const { STATE, BASELINE_FILE, RUN_FILE, AUTH, withDb, restore, writePrivate } = require('./lib/lifecycle');

async function uiLogin(browser, baseURL, email, password, file) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Username or email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
  await context.storageState({ path: file });
  await context.close();
}

module.exports = async (config) => {
  const baseURL = config.projects[0].use.baseURL;
  fs.mkdirSync(STATE, { recursive: true });
  fs.mkdirSync(AUTH, { recursive: true });
  await warmUp();
  const adminUser = process.env.E2E_ADMIN_USER || 'admin';
  const runId = crypto.randomUUID();

  await withDb(async (database) => {
    const marker = await db.getMarker(database);
    if (marker) {
      const decision = decideRecovery({ marker, now: new Date(), host: os.hostname(), isAlive });
      if (decision.action === 'refuse') throw new Error(`[e2e] Refusing to run: ${decision.reason}`);
      console.log(`[e2e] a run crashed here earlier — restoring its baseline (deleting ${await db.dataCounts(database)})`);
      await restore(database);
    }
    const check = await db.preflight(database);
    if (!check.ok) {
      throw new Error(
        `Database is not at the baseline: ${check.problems.join(', ')}.\n` +
          'This suite wipes the database after every run. Refusing to run.'
      );
    }
    // Prove this is the database the deployed backend uses: same admin record
    const me = await login(adminUser, process.env.E2E_ADMIN_PASSWORD).then((t) => api(t).post('logout').then(() => t, () => t));
    const loggedIn = JSON.parse(Buffer.from(me.split('.')[1], 'base64url').toString()).id;
    const inDb = await database.collection('admins').findOne({ email: adminUser.trim().toLowerCase() });
    if (String(inDb?._id) !== String(loggedIn)) {
      throw new Error(
        `[e2e] E2E_DATABASE is not the database the backend at ${process.env.E2E_API_URL} uses ` +
          `(its admin is ${loggedIn}, this database's is ${inDb?._id}). Refusing to run.`
      );
    }
    writePrivate(BASELINE_FILE, JSON.stringify({ runId, db: database.databaseName, docs: await db.snapshot(database) }));
    await db.setMarker(database, { runId, host: os.hostname(), pid: process.pid });
  });
  // Teardown runs even when setup fails; it only wipes for the run that got this far
  process.env.E2E_RUN_ID = runId;

  try {
    const adminToken = await login(adminUser, process.env.E2E_ADMIN_PASSWORD);
    const admin = api(adminToken);
    const mechanic = {
      email: 'e2e-mechanic@e2e.test',
      password: `E2e-${crypto.randomBytes(9).toString('base64url')}`,
    };
    await admin.post('admin/create', {
      name: 'E2E',
      surname: 'Mechanic',
      email: mechanic.email,
      password: mechanic.password,
      role: 'mechanic',
    });
    const customer = await admin.post('client/create', {
      firstName: 'E2E',
      lastName: 'Customer',
      phone: '0770000001',
    });
    const vehicle = await admin.post('vehicle/create', {
      customer: customer._id,
      make: 'Toyota',
      model: 'Aqua',
      year: 2015,
      licensePlate: 'E2E-0001',
    });
    writePrivate(
      RUN_FILE,
      JSON.stringify({
        adminToken,
        mechanic,
        customer: { _id: customer._id, name: customer.name || 'E2E Customer' },
        vehicle: { _id: vehicle._id, plate: vehicle.licensePlate },
      })
    );

    const browser = await chromium.launch();
    try {
      await uiLogin(browser, baseURL, adminUser, process.env.E2E_ADMIN_PASSWORD, path.join(AUTH, 'admin.json'));
      await uiLogin(browser, baseURL, mechanic.email, mechanic.password, path.join(AUTH, 'mechanic.json'));
    } finally {
      await browser.close();
    }
  } catch (error) {
    // Undo now (teardown will find nothing left to do); keep the original error
    console.error(`[e2e] setup failed (${error.message}) — wiping back to the baseline`);
    await withDb(restore).catch((e) => console.error(`[e2e] restore after failed setup also failed: ${e.message}`));
    throw error;
  }
};
