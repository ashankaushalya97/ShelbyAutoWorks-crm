const { calculate } = require('@/helpers');

// The part of a customer payment that is garage income. Outside parts on a job
// bill (invoice.partsTotal) are passed through to the shop at cost, so a payment
// counts in proportion to the bill's services: amount × (amountDue − parts) / amountDue.
// A fully paid bill therefore contributes exactly its services total.
const serviceShare = (amount, { total = 0, discount = 0, partsTotal = 0 } = {}) => {
  const due = calculate.sub(total, discount);
  if (!partsTotal || due <= 0) return amount;
  // Multiply before dividing: currency.js rounds every step to cents, so a ratio
  // computed first (0.7353 → 0.74) would skew the result
  return calculate.divide(calculate.multiply(amount, calculate.sub(due, partsTotal)), due);
};

module.exports = { serviceShare };
