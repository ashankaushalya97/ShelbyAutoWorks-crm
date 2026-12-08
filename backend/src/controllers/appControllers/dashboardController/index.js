const mongoose = require('mongoose');
const { monthRange, previousMonths } = require('@/utils/monthRange');
const buildPnl = require('./buildPnl');

const TREND_MONTHS = 6;

// Sum `amount` per month in one query. Bucket boundaries are the month start
// dates, so each document lands in [start of month, start of next month).
const sumByMonth = async (modelName, months) => {
  const boundaries = [...months.map((m) => monthRange(m).start), monthRange(months.at(-1)).end];

  const buckets = await mongoose
    .model(modelName)
    .aggregate([
      { $match: { removed: false, date: { $gte: boundaries[0], $lt: boundaries.at(-1) } } },
      { $bucket: { groupBy: '$date', boundaries, output: { total: { $sum: '$amount' } } } },
    ]);

  // Bucket _id is its lower boundary → map back to 'YYYY-MM'
  return Object.fromEntries(
    buckets.map(({ _id, total }) => [
      months[boundaries.findIndex((b) => b.getTime() === _id.getTime())],
      total,
    ])
  );
};

const pnl = async (req, res) => {
  const { month } = req.query; // format: YYYY-MM

  if (!monthRange(month)) {
    return res.status(400).json({
      success: false,
      result: null,
      message: 'month query param required in YYYY-MM format',
    });
  }

  // Revenue is cash-basis: Payments by the date received, not invoice date
  const months = previousMonths(month, TREND_MONTHS);
  const [revenue, expenses] = await Promise.all([
    sumByMonth('Payment', months),
    sumByMonth('Expense', months),
  ]);

  return res.status(200).json({
    success: true,
    result: buildPnl({ month, months, revenue, expenses }),
    message: 'P&L data retrieved',
  });
};

module.exports = { pnl };
