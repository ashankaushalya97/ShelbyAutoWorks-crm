const { test, expect } = require('../fixtures');
const { rowAction, searchSelect, uniq, field } = require('../lib/ui');

test('add a vehicle for a customer; the list shows it', async ({ adminPage: page, run }) => {
  const plate = `e2e-${uniq()}`;
  await page.goto('/vehicle');
  await page.getByRole('button', { name: 'Add New Vehicle' }).click();
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Submit' }) });
  await searchSelect(page, form, 'Owner (Customer)', 'E2E', run.customer.name);
  await field(form, 'Make').fill('Honda');
  await field(form, 'Model').fill('Fit');
  await field(form, 'Year').fill('2014');
  await field(form, 'Licence Plate').fill(plate);
  await form.getByRole('button', { name: 'Submit' }).click();
  const row = page.getByRole('row', { name: new RegExp(plate.toUpperCase()) });
  await expect(row).toContainText('Honda');
  await expect(row).toContainText('Fit');
  await expect(row).toContainText(run.customer.name);
});

test("a vehicle's Jobs action opens that vehicle's jobs", async ({ adminPage: page, adminApi, run }) => {
  const job = await adminApi.post('job/create', {
    client: run.customer._id,
    vehicle: run.vehicle._id,
    complaint: 'E2E noise from the front',
  });
  await page.goto('/vehicle');
  await rowAction(page, run.vehicle.plate, 'Jobs');
  await expect(page).toHaveURL(new RegExp(`/jobs\\?vehicle=${run.vehicle._id}`));
  await expect(page.getByRole('row', { name: new RegExp(job.jobNumber) })).toBeVisible();
});
