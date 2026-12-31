const { test, expect } = require('../fixtures');

// Editing the profile is turned off: the name and username can't be changed from here
test('the profile is read-only and shows the username', async ({ adminPage: page }) => {
  await page.goto('/profile');
  await expect(page.getByRole('button', { name: 'Update Password' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  const labels = page.locator('.ant-descriptions-item-label');
  await expect(labels.getByText('Username', { exact: true })).toBeVisible();
  await expect(labels.getByText('Email', { exact: true })).toHaveCount(0);
});
