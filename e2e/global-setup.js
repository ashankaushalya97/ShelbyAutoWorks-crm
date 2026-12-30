// Spec §6 steps 1–5: recover from a crashed run, refuse real data, snapshot the
// baseline, create the shared run data and log both roles in through the UI.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require('@playwright/test');
const db = require('./lib/db');
const { api, login, warmUp } = require('./lib/api');
const { STATE, BASELINE_FILE, RUN_FILE, AUTH, withDb, restore } = require('./lib/lifecycle');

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

  await withDb(async (database) => {
    if (await db.hasMarker(database)) {
      console.log('[e2e] previous run was interrupted — restoring its baseline first');
      await restore(database);
    }
    const check = await db.preflight(database);
    if (!check.ok) {
      throw new Error(
        `Database is not at the baseline: ${check.problems.join(', ')}.\n` +
          'This suite wipes the database after every run. Refusing to run.'
      );
    }
    fs.writeFileSync(BASELINE_FILE, JSON.stringify(await db.snapshot(database)));
    await db.setMarker(database);
  });

  try {
    const adminUser = process.env.E2E_ADMIN_USER || 'admin';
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
    fs.writeFileSync(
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
    // globalTeardown may not run when globalSetup fails, so undo here (restore is idempotent)
    console.error('[e2e] setup failed — wiping back to the baseline');
    await withDb(restore);
    throw error;
  }
};
