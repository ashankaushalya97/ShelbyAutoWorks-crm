const { test, expect } = require('../fixtures');

const restore = (adminApi) =>
  adminApi.patch('admin/profile/update', { name: 'Admin', surname: '', email: process.env.E2E_ADMIN_USER || 'admin' });

// KNOWN BUG: Save calls PATCH admin/profile/update/<id>, but the backend route is
// admin/profile/update — the save 404s and the page shows Error 404
// (frontend/src/redux/auth/actions.js updateProfile, since upstream commit 5fffcf97).
test('admin edits their name, and it shows on the profile', async ({ adminPage: page, adminApi }) => {
  test.fail(true, 'App bug: profile Save calls a URL the backend does not have (404)');
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByLabel('Username or email')).toBeVisible();
  await page.getByLabel('First Name').fill('E2E Admin');
  await page.getByLabel('Last Name').fill('Tester');
  await page.getByRole('button', { name: 'Save' }).click();
  try {
    await expect(page.getByText('E2E Admin').first()).toBeVisible({ timeout: 5000 });
  } finally {
    await restore(adminApi); // teardown restores it too
  }
});

// KNOWN BUG: the profile form requires Last Name, but the admin account has none
// (and the Users page treats it as optional), so changing only the first name is blocked.
test('admin can save the profile without a last name', async ({ adminPage: page, adminApi }) => {
  test.fail(true, 'App bug: profile form requires Last Name (Users page does not)');
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('First Name').fill('E2E Admin');
  await page.getByLabel('Last Name').fill('');
  await page.getByRole('button', { name: 'Save' }).click();
  try {
    await expect(page.getByText('E2E Admin').first()).toBeVisible({ timeout: 5000 });
  } finally {
    await restore(adminApi);
  }
});
