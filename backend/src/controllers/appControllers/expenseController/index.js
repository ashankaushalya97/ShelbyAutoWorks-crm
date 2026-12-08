const mongoose = require('mongoose');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const buildExpenseQuery = require('./buildExpenseQuery');

const methods = createCRUDController('Expense');

const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Paginated list with ?month=YYYY-MM&category=... filters, newest first.
// Also honours the DataTable search box (?q=...) on the description.
methods.list = async (req, res) => {
  const Model = mongoose.model('Expense');
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.items, 10) || 10;

  const query = buildExpenseQuery(req.query);
  if (req.query.q) query.description = { $regex: new RegExp(escapeRegex(req.query.q), 'i') };

  const [result, count] = await Promise.all([
    Model.find(query)
      .sort({ date: -1, created: -1 })
      .skip(page * limit - limit)
      .limit(limit)
      .exec(),
    Model.countDocuments(query),
  ]);

  const pagination = { page, pages: Math.ceil(count / limit), count };
  return res.status(count > 0 ? 200 : 203).json({
    success: true,
    result,
    pagination,
    message: count > 0 ? 'Successfully found all documents' : 'Collection is Empty',
  });
};

// Total for the same filters as the list — shown in the expense list header
methods.summary = async (req, res) => {
  const Model = mongoose.model('Expense');

  const [totals] = await Model.aggregate([
    { $match: buildExpenseQuery(req.query) },
    { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
  ]);

  return res.status(200).json({
    success: true,
    result: { total: totals?.total || 0, count: totals?.count || 0 },
    message: 'Expense summary',
  });
};

module.exports = methods;
