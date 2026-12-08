// Months are 'YYYY-MM' strings. Ranges use server-local time, half-open:
// [first day of month, first day of next month).

const monthRange = (month) => {
  if (typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month)) return null;

  const [year, monthNum] = month.split('-').map(Number);
  if (monthNum < 1 || monthNum > 12) return null;

  return { start: new Date(year, monthNum - 1, 1), end: new Date(year, monthNum, 1) };
};

const toMonth = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

// The `count` months ending at (and including) `month`, oldest first
const previousMonths = (month, count) => {
  const { start } = monthRange(month);
  const months = [];
  for (let i = count - 1; i >= 0; i--) {
    months.push(toMonth(new Date(start.getFullYear(), start.getMonth() - i, 1)));
  }
  return months;
};

module.exports = { monthRange, previousMonths, toMonth };
