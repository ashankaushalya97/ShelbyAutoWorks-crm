const { test, expect } = require('../fixtures');
const { lkr, defaultPaymentMode } = require('../lib/run-data');

const MONTH = '2024-01'; // fixed past month: only this file puts money in it

test.beforeAll(async ({ adminApi, run }) => {
  const job = await adminApi.post('job/create', {
    client: run.customer._id, vehicle: run.vehicle._id,
    services: [{ name: 'E2E P&L service', quantity: 1, price: 20000 }],
  });
  await adminApi.patch(`job/update/${job._id}`, { status: 'completed' });
  const invoice = await adminApi.post(`job/bill/${job._id}`);
  const mode = await defaultPaymentMode(adminApi);
  await adminApi.post('payment/create', {
    invoice: invoice._id, client: run.customer._id, amount: 20000, paymentMode: mode._id,
    date: `${MONTH}-10T08:00:00.000Z`, currency: invoice.currency,
  });
  await adminApi.post('expense/create', { date: `${MONTH}-15T08:00:00.000Z`, amount: 5000, category: 'rent', description: 'E2E P&L rent' });
});

async function pickMonth(page, month) {
  const card = page.locator('.ant-card').filter({ hasText: 'Monthly P&L' }).first();
  const input = card.locator('.ant-picker input');
  await input.click();
  await input.fill(month);
  await input.press('Enter');
  return card;
}

// Revenue 20,000 (payment received that month), expenses 5,000 → profit 15,000,
// split mechanic 50% / partner 25% / partner 25%
test('admin sees the month, the profit and the 50/25/25 split', async ({ adminPage: page }) => {
  await page.goto('/');
  const card = await pickMonth(page, MONTH);
  const stat = (title) => page.locator('.ant-statistic').filter({ hasText: title });
  await expect(stat('Total Revenue')).toContainText('20,000');
  await expect(stat('Total Expenses')).toContainText('5,000');
  await expect(stat('Net Profit')).toContainText('15,000');
  await expect(page.locator('.ant-card').filter({ hasText: "Mechanic's Share (50%)" }).last()).toContainText(lkr(7500));
  await expect(page.locator('.ant-card').filter({ hasText: 'Partner 1 Share (25%)' }).last()).toContainText(lkr(3750));
  await expect(page.locator('.ant-card').filter({ hasText: 'Partner 2 Share (25%)' }).last()).toContainText(lkr(3750));
  await expect(card.getByRole('row', { name: /Jan(uary)? 2024|2024-01/ })).toContainText(lkr(15000));
});

test('the mechanic sees the P&L but not the split, and the API leaves it out', async ({ mechanicPage: page, run }) => {
  await page.goto('/');
  await pickMonth(page, MONTH);
  await expect(page.locator('.ant-statistic').filter({ hasText: 'Net Profit' })).toContainText('15,000');
  await expect(page.getByText("Mechanic's Share (50%)")).toHaveCount(0);

  const { api, login } = require('../lib/api');
  const pnl = await api(await login(run.mechanic.email, run.mechanic.password)).get(`dashboard/pnl?month=${MONTH}`);
  expect(pnl.mechanicShare).toBeUndefined();
  expect(pnl.partnerShare).toBeUndefined();
});
