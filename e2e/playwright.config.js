// Runs against the deployed app. globalSetup refuses to start if the database holds
// real data; globalTeardown wipes it back to the baseline after every run.
const path = require('path');
const { defineConfig } = require('@playwright/test');
require('dotenv').config({ path: path.join(__dirname, '.env') });

for (const name of ['E2E_BASE_URL', 'E2E_API_URL', 'E2E_DATABASE', 'E2E_ADMIN_PASSWORD']) {
  if (!process.env[name]) throw new Error(`${name} is not set — copy .env.example to .env`);
}

module.exports = defineConfig({
  testDir: './tests',
  globalSetup: require.resolve('./global-setup.js'),
  globalTeardown: require.resolve('./global-teardown.js'),
  // One shared database and sequential bill numbers: one worker, files in order
  workers: 1,
  fullyParallel: false,
  // Over the internet to Vercel + Atlas; a test that only passes on retry shows as flaky
  retries: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL,
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
