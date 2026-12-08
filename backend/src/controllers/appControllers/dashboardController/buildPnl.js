const { calculate } = require('@/helpers');

// Profit split (spec §7): mechanic 50%, each of the two investing partners 25%
const MECHANIC_SHARE = 0.5;
const PARTNER_SHARE = 0.25;

const money = (n) => calculate.add(n || 0, 0);

// Shapes per-month revenue/expense totals into the /dashboard/pnl response.
// `revenue` and `expenses` map 'YYYY-MM' → amount; months without data count as 0.
const buildPnl = ({ month, months, revenue, expenses }) => {
  const trend = months.map((m) => {
    const mRevenue = money(revenue[m]);
    const mExpenses = money(expenses[m]);
    return {
      month: m,
      revenue: mRevenue,
      expenses: mExpenses,
      netProfit: calculate.sub(mRevenue, mExpenses),
    };
  });

  const current = trend.find((t) => t.month === month);

  return {
    month,
    totalRevenue: current.revenue,
    totalExpenses: current.expenses,
    netProfit: current.netProfit,
    mechanicShare: calculate.multiply(current.netProfit, MECHANIC_SHARE),
    partnerShare: calculate.multiply(current.netProfit, PARTNER_SHARE),
    trend,
  };
};

module.exports = buildPnl;
