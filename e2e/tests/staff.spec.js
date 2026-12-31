const { test, expect } = require('../fixtures');
const { field, uniq } = require('../lib/ui');

test('admin adds a staff member with a salary, then edits the salary', async ({ adminPage: page }) => {
  const name = `E2E Kamal ${uniq()}`;
  await page.goto('/staff');
  await page.getByRole('button', { name: 'Add Staff Member' }).click();
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Submit' }) });
  await field(form, 'Name').fill(name);
  await field(form, 'Role').fill('Helper');
  await field(form, 'Monthly Salary (LKR)').fill('45000');
  await form.getByRole('button', { name: 'Submit' }).click();
  const row = page.getByRole('row', { name: new RegExp(name) });
  await expect(row).toContainText('45,000');

  // After adding, the side panel shows the new record with its own Edit
  const panel = page.locator('.ant-drawer:visible');
  await expect(panel).toContainText(name);
  // No start date was entered: it stays blank, not "Invalid Date" or today
  await expect(panel).not.toContainText('Invalid Date');
  await expect(row).not.toContainText(new Date().toLocaleDateString('en-GB'));
  await panel.getByText('Edit', { exact: true }).click();
  const edit = page.locator('form').filter({ has: page.getByRole('button', { name: 'Save' }) });
  await field(edit, 'Monthly Salary (LKR)').fill('50000');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(row).toContainText('50,000');
});
