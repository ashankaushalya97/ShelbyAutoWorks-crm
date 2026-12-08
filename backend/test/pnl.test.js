require('module-alias/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const buildPnl = require('@/controllers/appControllers/dashboardController/buildPnl');

const months = ['2026-01', '2026-02', '2026-03'];

test('selected month totals, profit split and trend', () => {
  const result = buildPnl({
    month: '2026-03',
    months,
    revenue: { '2026-01': 1000, '2026-03': 50000 },
    expenses: { '2026-02': 300, '2026-03': 20000 },
  });

  assert.equal(result.month, '2026-03');
  assert.equal(result.totalRevenue, 50000);
  assert.equal(result.totalExpenses, 20000);
  assert.equal(result.netProfit, 30000);
  assert.equal(result.mechanicShare, 15000);
  assert.equal(result.partnerShare, 7500);
  assert.deepEqual(result.trend, [
    { month: '2026-01', revenue: 1000, expenses: 0, netProfit: 1000 },
    { month: '2026-02', revenue: 0, expenses: 300, netProfit: -300 },
    { month: '2026-03', revenue: 50000, expenses: 20000, netProfit: 30000 },
  ]);
});

test('money is rounded to cents without floating point drift', () => {
  const r = buildPnl({
    month: '2026-03',
    months,
    revenue: { '2026-03': 0.1 + 0.2 }, // 0.30000000000000004
    expenses: { '2026-03': 0.1 },
  });
  assert.equal(r.totalRevenue, 0.3);
  assert.equal(r.netProfit, 0.2);

  const odd = buildPnl({ month: '2026-03', months, revenue: { '2026-03': 100.01 }, expenses: {} });
  assert.equal(odd.mechanicShare, 50.01); // 50.005 rounds half up
  assert.equal(odd.partnerShare, 25); // 25.0025
});

test('a loss is split the same way', () => {
  const r = buildPnl({ month: '2026-03', months, revenue: {}, expenses: { '2026-03': 1000 } });
  assert.equal(r.netProfit, -1000);
  assert.equal(r.mechanicShare, -500);
  assert.equal(r.partnerShare, -250);
});
