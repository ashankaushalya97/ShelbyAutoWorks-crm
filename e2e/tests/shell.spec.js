const { test, expect } = require('../fixtures');
const { openHeaderMenu } = require('../lib/ui');

test('the tab title is the garage, not IDURAR', async ({ adminPage: page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Shelby Auto Works');
  expect(await page.content()).not.toMatch(/idurar/i);
});

test('the tab icon is the wrench SVG', async ({ adminPage: page }) => {
  await page.goto('/');
  await expect(page.locator('link[rel=icon]')).toHaveAttribute('href', '/favicon.svg');
  const res = await page.request.get('/favicon.svg');
  expect(res.ok()).toBe(true);
  expect(res.headers()['content-type']).toContain('image/svg+xml');
});

test("admin's header menu has Profile Settings and App Settings", async ({ adminPage: page }) => {
  await page.goto('/');
  const menu = await openHeaderMenu(page);
  await expect(menu.getByText('Profile Settings')).toBeVisible();
  await expect(menu.getByText('App Settings')).toBeVisible();
});

test("mechanic's header menu has only Logout", async ({ mechanicPage: page }) => {
  await page.goto('/');
  const menu = await openHeaderMenu(page);
  await expect(menu.getByText('Logout')).toBeVisible();
  await expect(menu.getByText('Profile Settings')).toHaveCount(0);
  await expect(menu.getByText('App Settings')).toHaveCount(0);
});

test('the profile has no photo upload', async ({ adminPage: page }) => {
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByLabel('Username or email')).toBeVisible();
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  await expect(page.getByText(/upload|photo|avatar/i)).toHaveCount(0);
});

test('no Download buttons on any list page', async ({ adminPage: page }) => {
  for (const path of ['/', '/jobs', '/customer', '/vehicle', '/invoice', '/quote', '/payment', '/expense', '/vendor-bills']) {
    await page.goto(path);
    await expect(page.locator('.ant-menu-item').first()).toBeVisible();
    await expect(page.getByText(/download/i), path).toHaveCount(0);
  }
});
