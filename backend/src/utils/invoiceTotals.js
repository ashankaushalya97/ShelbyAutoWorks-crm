const { calculate } = require('@/helpers');

// Line totals and invoice totals. `partsTotal` is the share of the bill that is
// outside parts passed through to the customer at cost (kind: 'part') — the P&L
// leaves it out of garage revenue.
const computeInvoiceTotals = ({ items = [], taxRate = 0 }) => {
  let subTotal = 0;
  let partsTotal = 0;

  const lines = items.map((item) => {
    const total = calculate.multiply(item.quantity, item.price);
    const kind = item.kind === 'part' ? 'part' : 'service';
    subTotal = calculate.add(subTotal, total);
    if (kind === 'part') partsTotal = calculate.add(partsTotal, total);
    return { ...item, kind, total };
  });

  const taxTotal = calculate.multiply(subTotal, taxRate / 100);

  return {
    items: lines,
    subTotal,
    taxTotal,
    total: calculate.add(subTotal, taxTotal),
    partsTotal,
  };
};

module.exports = { computeInvoiceTotals };
