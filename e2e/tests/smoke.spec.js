const { test, expect } = require('../fixtures');

test('admin lands on the dashboard', async ({ adminPage: page }) => {
  await page.goto('/');
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByRole('menuitem', { name: /jobs/i })).toBeVisible();
});

test('mechanic lands on the dashboard', async ({ mechanicPage: page }) => {
  await page.goto('/');
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByRole('menuitem', { name: /jobs/i })).toBeVisible();
});
