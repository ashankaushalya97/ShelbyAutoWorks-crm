const { test, expect } = require('../fixtures');
const { searchSelect, watchServerErrors, uniq } = require('../lib/ui');

const lkr = (n) => `LKR ${n.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
const modal = (page) => page.locator('.ant-modal:visible');
// The newest popconfirm (an earlier one may still be fading out)
const popconfirm = (page) => page.locator('.ant-popconfirm:visible').last();
const okPopconfirm = (page) => popconfirm(page).getByRole('button', { name: 'OK' }).click();
const servicesCard = (page) => page.locator('.ant-card').filter({ has: page.getByText('Services', { exact: true }) });
const partsCard = (page) => page.locator('.ant-card').filter({ has: page.getByText('Outside parts (shop credit bills)') });

async function newJob(adminApi, run, extra = {}) {
  return adminApi.post('job/create', { client: run.customer._id, vehicle: run.vehicle._id, ...extra });
}
const addPart = (adminApi, job, vendor, description, amount) =>
  adminApi.post('vendorbill/create', { job: job._id, vendor, description, amount, reference: `E2E-${uniq()}` });

test.describe('open a job', () => {
  test('the mechanic types a customer name, picks their vehicle and opens the job', async ({ mechanicPage: page, adminApi, run }) => {
    // Another customer's car must not be offered for this customer
    const other = await adminApi.post('client/create', { firstName: 'E2E Other', lastName: uniq(), phone: '0779999999' });
    await adminApi.post('vehicle/create', { customer: other._id, make: 'Nissan', model: 'Leaf', licensePlate: 'E2E-OTHER' });
    const errors = watchServerErrors(page);

    await page.goto('/jobs');
    await page.getByRole('button', { name: 'Open job' }).click();
    const form = modal(page);
    await searchSelect(page, form, 'Customer', 'E2E Cus', run.customer.name);
    await form.locator('.ant-form-item').filter({ has: page.getByText('Vehicle', { exact: true }) })
      .locator('.ant-select-selector').click();
    const options = page.locator('.ant-select-dropdown:visible');
    await expect(options).toContainText(run.vehicle.plate);
    await expect(options).not.toContainText('E2E-OTHER');
    await options.getByText(run.vehicle.plate).click();
    await form.getByLabel('Mileage (km)').fill('45000');
    await form.getByLabel("Customer's complaint").fill('E2E grinding when braking');
    await form.getByRole('button', { name: 'Open job' }).click();

    await expect(page).toHaveURL(/\/jobs\/[0-9a-f]{24}$/);
    await expect(page.getByText('E2E grinding when braking')).toBeVisible();
    await expect(page.getByText('45,000 km')).toBeVisible();
    expect(errors, 'typing in the customer search must not cause a server error').toEqual([]);
  });

  test("quick-add a vehicle for the chosen customer from inside the form", async ({ adminPage: page, run }) => {
    const plate = `E2E-Q${uniq().toUpperCase()}`;
    await page.goto('/jobs');
    await page.getByRole('button', { name: 'Open job' }).click();
    const form = modal(page);
    await searchSelect(page, form, 'Customer', 'E2E Cus', run.customer.name);
    await form.getByTitle('Add new vehicle').click();
    const quick = page.locator('.ant-modal:visible').filter({ hasText: 'Add New Vehicle' });
    await quick.getByLabel('Make').fill('Suzuki');
    await quick.getByLabel('Model').fill('Alto');
    await quick.getByLabel('Licence Plate').fill(plate);
    await quick.getByRole('button', { name: 'Save Vehicle' }).click();
    await expect(quick).toBeHidden();
    await expect(form).toContainText(plate);
  });
});

test('services: add, edit and remove; the bill total follows', async ({ adminPage: page, adminApi, run }) => {
  const job = await newJob(adminApi, run);
  await page.goto(`/jobs/${job._id}`);

  await servicesCard(page).getByRole('button', { name: 'Add service' }).click();
  await modal(page).getByLabel('Service / repair').fill('E2E Brake service');
  await modal(page).getByLabel('Quantity').fill('2');
  await modal(page).getByLabel('Price (LKR)').fill('3500');
  await modal(page).getByRole('button', { name: 'Add service' }).click();
  const row = servicesCard(page).getByRole('row', { name: /E2E Brake service/ });
  await expect(row).toContainText(lkr(7000));
  await expect(page.getByText(lkr(7000)).last()).toBeVisible();

  await row.getByRole('button', { name: 'Edit' }).click();
  await modal(page).getByLabel('Price (LKR)').fill('4000');
  await modal(page).getByRole('button', { name: 'Save' }).click();
  await expect(row).toContainText(lkr(8000));

  await row.getByRole('button', { name: 'Remove' }).click();
  await okPopconfirm(page);
  await expect(servicesCard(page).getByText('No services yet')).toBeVisible();
});

test('status: waiting for parts → completed → re-open → cancel', async ({ adminPage: page, adminApi, run }) => {
  const job = await newJob(adminApi, run);
  await page.goto(`/jobs/${job._id}`);
  const header = page.locator('.ant-card-head').first();
  await expect(header).toContainText('Open');

  await page.getByRole('button', { name: 'Waiting for parts' }).click();
  await expect(header).toContainText('Waiting parts');
  await page.getByRole('button', { name: 'Mark completed' }).click();
  await expect(header).toContainText('Completed');
  await page.getByRole('button', { name: 'Re-open' }).click();
  await expect(header).toContainText('Open');

  await page.getByRole('button', { name: 'Cancel job' }).click();
  await okPopconfirm(page);
  await expect(header).toContainText('Cancelled');
  await expect(page.getByRole('button', { name: 'Add service' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add part' })).toHaveCount(0);
});

test('a job with outside parts cannot be cancelled', async ({ adminPage: page, adminApi, run }) => {
  const job = await newJob(adminApi, run);
  await addPart(adminApi, job, 'E2E Shop', 'E2E filter', 1500);
  await page.goto(`/jobs/${job._id}`);
  await page.getByRole('button', { name: 'Cancel job' }).click();
  await okPopconfirm(page);
  await expect(page.getByText('Remove the outside parts from this job before cancelling it.')).toBeVisible();
});

test.describe('outside parts', () => {
  test('add a part through the form, then edit it', async ({ adminPage: page, adminApi, run }) => {
    const job = await newJob(adminApi, run);
    await page.goto(`/jobs/${job._id}`);
    await partsCard(page).getByRole('button', { name: 'Add part' }).click();
    await modal(page).getByLabel('Shop', { exact: true }).fill('E2E Lanka Auto Parts');
    await modal(page).getByLabel('Part', { exact: true }).fill('E2E front brake pads');
    await modal(page).getByLabel('Amount charged by the shop (LKR)').fill('12000');
    await modal(page).getByLabel('Shop bill / receipt no.').fill('LAP-881');
    await modal(page).getByRole('button', { name: 'Add part' }).click();
    const row = partsCard(page).getByRole('row', { name: /E2E front brake pads/ });
    await expect(row).toContainText('E2E Lanka Auto Parts');
    await expect(row).toContainText(lkr(12000));
    await expect(row).toContainText('Unsettled');

    await row.getByRole('button', { name: 'Edit' }).click();
    await modal(page).getByLabel('Amount charged by the shop (LKR)').fill('12500');
    await modal(page).getByRole('button', { name: 'Save' }).click();
    await expect(row).toContainText(lkr(12500));
  });

  test('parts are grouped per shop with a total row, and Settle all pays a shop', async ({ adminPage: page, adminApi, run }) => {
    const job = await newJob(adminApi, run);
    await addPart(adminApi, job, 'abc motors', 'E2E pads', 12000);
    await addPart(adminApi, job, 'City Spares', 'E2E radiator', 6200);
    await addPart(adminApi, job, 'ABC Motors ', 'E2E oil filter', 4500); // same shop, other spelling
    await page.goto(`/jobs/${job._id}`);

    const rows = partsCard(page).locator('tbody tr.ant-table-row');
    // abc motors' parts together, then their total, then City Spares (one part, no total row)
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toContainText('E2E pads');
    await expect(rows.nth(1)).toContainText('E2E oil filter');
    const total = rows.nth(2);
    await expect(total).toContainText('Total for abc motors (2 parts)');
    await expect(total).toContainText(lkr(16500));
    await expect(total).toContainText(`Owed ${lkr(16500)}`);
    await expect(rows.nth(3)).toContainText('E2E radiator');
    await expect(partsCard(page).getByText(/Total for City Spares/)).toHaveCount(0);

    // Settle one part: the total row's amount owed drops
    await rows.nth(0).getByRole('button', { name: 'Settle' }).click();
    await okPopconfirm(page);
    await expect(rows.nth(0)).toContainText('Settled');
    await expect(total).toContainText(`Owed ${lkr(4500)}`);

    // Settle all: the rest of that shop's parts are paid, City Spares is not touched
    await total.getByRole('button', { name: 'Settle all' }).click();
    await expect(popconfirm(page)).toContainText('Mark the unpaid part from abc motors as paid in full?');
    await okPopconfirm(page);
    await expect(total).toContainText('All settled');
    await expect(rows.nth(1)).toContainText('Settled');
    await expect(total.getByRole('button', { name: 'Settle all' })).toHaveCount(0);
    await expect(rows.nth(3)).toContainText('Unsettled');
  });

  test('Settle all asks about every unpaid part of the shop', async ({ adminPage: page, adminApi, run }) => {
    const job = await newJob(adminApi, run);
    await addPart(adminApi, job, 'E2E Kandy Motors', 'E2E belt', 3000);
    await addPart(adminApi, job, 'E2E Kandy Motors', 'E2E plugs', 2000);
    await page.goto(`/jobs/${job._id}`);
    const total = partsCard(page).getByRole('row', { name: /Total for E2E Kandy Motors/ });
    await total.getByRole('button', { name: 'Settle all' }).click();
    await expect(popconfirm(page)).toContainText('Mark all 2 unpaid parts from E2E Kandy Motors as paid in full?');
    await okPopconfirm(page);
    await expect(total).toContainText('All settled');
  });

  test('Un-settle and Remove are admin-only', async ({ adminPage, mechanicPage, adminApi, run }) => {
    const job = await newJob(adminApi, run);
    const part = await addPart(adminApi, job, 'E2E Shop', 'E2E hose', 900);
    await adminApi.patch(`vendorbill/settle/${part._id}`);

    await mechanicPage.goto(`/jobs/${job._id}`);
    const mRow = partsCard(mechanicPage).getByRole('row', { name: /E2E hose/ });
    await expect(mRow).toContainText('Settled');
    await expect(mRow.getByRole('button', { name: 'Un-settle' })).toHaveCount(0);
    await expect(mRow.getByRole('button', { name: 'Remove' })).toHaveCount(0);

    await adminPage.goto(`/jobs/${job._id}`);
    const aRow = partsCard(adminPage).getByRole('row', { name: /E2E hose/ });
    await aRow.getByRole('button', { name: 'Un-settle' }).click();
    await okPopconfirm(adminPage);
    await expect(aRow).toContainText('Unsettled');
    await aRow.getByRole('button', { name: 'Remove' }).click();
    await okPopconfirm(adminPage);
    await expect(partsCard(adminPage).getByText('No outside parts')).toBeVisible();
  });
});

test.describe('create bill', () => {
  test('is refused while the job has no services', async ({ adminPage: page, adminApi, run }) => {
    const job = await newJob(adminApi, run);
    await adminApi.patch(`job/update/${job._id}`, { status: 'completed' });
    await page.goto(`/jobs/${job._id}`);
    await page.getByRole('button', { name: 'Create bill' }).click();
    await okPopconfirm(page);
    await expect(page.getByText('Add at least one service before creating the bill.')).toBeVisible();
  });

  test('bills the services only, and the job is then locked', async ({ adminPage: page, adminApi, run }) => {
    const job = await newJob(adminApi, run, {
      services: [{ name: 'E2E Full service', quantity: 1, price: 9500 }],
    });
    await addPart(adminApi, job, 'E2E Shop', 'E2E air filter', 2100);
    await adminApi.patch(`job/update/${job._id}`, { status: 'completed' });
    await page.goto(`/jobs/${job._id}`);
    await page.getByRole('button', { name: 'Create bill' }).click();
    await okPopconfirm(page);

    await expect(page).toHaveURL(/\/invoice\/read\/[0-9a-f]{24}$/);
    await expect(page.getByText('E2E Full service')).toBeVisible();
    await expect(page.getByText('E2E air filter')).toHaveCount(0);

    await page.goto(`/jobs/${job._id}`);
    await expect(page.locator('.ant-card-head').first()).toContainText('Billed');
    await expect(page.getByText('This job is billed.', { exact: false })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add service' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'View bill' })).toBeVisible();
    // Shop bills can still be settled on a billed job
    await expect(partsCard(page).getByRole('button', { name: 'Settle' })).toBeVisible();
  });
});
