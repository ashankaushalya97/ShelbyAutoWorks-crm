const mongoose = require('mongoose');
const { monthRange, previousMonths } = require('@/utils/monthRange');
const buildPnl = require('./buildPnl');
const { calculate } = require('@/helpers');
const { serviceShare } = require('@/utils/serviceShare');
const { isAdminRole } = require('@/utils/roles');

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

// Customer payments per month, counting only the garage's service share of each
// (outside parts on job bills pass through to the shop — see serviceShare).
const revenueByMonth = async (months) => {
  const boundaries = [...months.map((m) => monthRange(m).start), monthRange(months.at(-1)).end];

  const buckets = await mongoose.model('Payment').aggregate([
    { $match: { removed: false, date: { $gte: boundaries[0], $lt: boundaries.at(-1) } } },
    {
      $lookup: {
        from: 'invoices',
        localField: 'invoice',
        foreignField: '_id',
        as: 'bill',
        pipeline: [{ $project: { total: 1, discount: 1, partsTotal: 1 } }],
      },
    },
    {
      $bucket: {
        groupBy: '$date',
        boundaries,
        output: { payments: { $push: { amount: '$amount', bill: { $first: '$bill' } } } },
      },
    },
  ]);

  return Object.fromEntries(
    buckets.map(({ _id, payments }) => [
      months[boundaries.findIndex((b) => b.getTime() === _id.getTime())],
      payments.reduce((sum, p) => calculate.add(sum, serviceShare(p.amount, p.bill || {})), 0),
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
    revenueByMonth(months),
    sumByMonth('Expense', months),
  ]);

  const result = buildPnl({ month, months, revenue, expenses });
  // The profit split is for the partners only
  if (!isAdminRole(req.admin?.role)) {
    delete result.mechanicShare;
    delete result.partnerShare;
  }

  return res.status(200).json({
    success: true,
    result,
    message: 'P&L data retrieved',
  });
};

module.exports = { pnl };
