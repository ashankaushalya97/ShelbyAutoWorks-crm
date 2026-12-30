const { test, expect } = require('../fixtures');
const { uniq } = require('../lib/ui');
const { lkr, billedJob, pay } = require('../lib/run-data');

test('filters, the per-shop summary, totals and links to the job', async ({ adminPage: page, adminApi, run }) => {
  const shop = `E2E Vendor ${uniq()}`;
  const job = await adminApi.post('job/create', { client: run.customer._id, vehicle: run.vehicle._id });
  const a = await adminApi.post('vendorbill/create', { job: job._id, vendor: shop, description: 'E2E gasket', amount: 2500 });
  await adminApi.post('vendorbill/create', { job: job._id, vendor: shop, description: 'E2E bolts', amount: 500 });
  await adminApi.patch(`vendorbill/settle/${a._id}`);

  await page.goto('/vendor-bills');
  // Unsettled is the default view: only the unpaid part
  await expect(page.getByRole('row', { name: /E2E bolts/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /E2E gasket/ })).toHaveCount(0);
  await expect(page.locator('.ant-tag', { hasText: `${shop}: ${lkr(500)} (1)` })).toBeVisible();

  await page.getByText('Settled', { exact: true }).click();
  await expect(page.getByRole('row', { name: /E2E gasket/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /E2E bolts/ })).toHaveCount(0);

  await page.getByText('All', { exact: true }).click();
  await expect(page.getByRole('row', { name: /E2E gasket/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /E2E bolts/ })).toBeVisible();

  await page.getByRole('row', { name: /E2E bolts/ }).getByRole('link', { name: job.jobNumber }).click();
  await expect(page).toHaveURL(new RegExp(`/jobs/${job._id}$`));
});

test('the header total is what is still owed to all shops', async ({ adminPage: page, adminApi }) => {
  const summary = await adminApi.get('vendorbill/summary');
  await page.goto('/vendor-bills');
  const stat = page.locator('.ant-statistic').filter({ hasText: 'Total owed to shops' });
  await expect(stat).toContainText(lkr(summary.unsettledTotal));
});

test("rows show whether the customer has paid that job's bill", async ({ adminPage: page, adminApi, run }) => {
  const job = await adminApi.post('job/create', {
    client: run.customer._id, vehicle: run.vehicle._id,
    services: [{ name: 'E2E Labour', quantity: 1, price: 3000 }],
  });
  await adminApi.post('vendorbill/create', { job: job._id, vendor: 'E2E Paid Check', description: 'E2E mount', amount: 800 });
  await adminApi.patch(`job/update/${job._id}`, { status: 'completed' });
  const invoice = await adminApi.post(`job/bill/${job._id}`);
  await page.goto('/vendor-bills');
  const row = page.getByRole('row', { name: /E2E mount/ });
  await expect(row).toContainText('Not yet');
  await pay(adminApi, invoice, invoice.total);
  await page.reload();
  await expect(row).toContainText('Paid');
});
