const Expense = require('@/models/appModels/Expense');
const { monthRange } = require('@/utils/monthRange');

const CATEGORIES = Expense.schema.path('category').enumValues;

// Mongo filter for the expense list/summary from ?month=YYYY-MM&category=...
// Unknown or malformed values are ignored rather than passed to the query.
const buildExpenseQuery = ({ month, category } = {}) => {
  const query = { removed: false };

  const range = monthRange(month);
  if (range) query.date = { $gte: range.start, $lt: range.end };

  if (typeof category === 'string' && CATEGORIES.includes(category)) query.category = category;

  return query;
};

module.exports = buildExpenseQuery;
