// `test` with a page per role (logged in by global-setup) and an admin API client.
const path = require('path');
const base = require('@playwright/test');
const { api } = require('./lib/api');
const { AUTH, readRun } = require('./lib/lifecycle');

const rolePage = (file) => async ({ browser }, use) => {
  const context = await browser.newContext({ storageState: path.join(AUTH, file) });
  const page = await context.newPage();
  await use(page);
  await context.close();
};

exports.test = base.test.extend({
  run: async ({}, use) => use(readRun()),
  adminPage: rolePage('admin.json'),
  mechanicPage: rolePage('mechanic.json'),
  adminApi: async ({ run }, use) => use(api(run.adminToken)),
});
exports.expect = base.expect;
