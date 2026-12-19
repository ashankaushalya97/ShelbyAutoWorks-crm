const mongoose = require('mongoose');

const { calculate } = require('@/helpers');
const { computeInvoiceTotals } = require('@/utils/invoiceTotals');
const recordInvoicePayment = require('./recordInvoicePayment');

// Saves a new invoice from already-validated fields: totals, payment status,
// INV-YYYYMM-XXX numbering, and the matching Payment when created as paid.
// Used by invoice create and by "Create bill" on a job.
const createInvoiceRecord = async ({ body, adminId }) => {
  const Model = mongoose.model('Invoice');
  const { items = [], taxRate = 0, discount = 0 } = body;
  const invoice = { ...body };

  const totals = computeInvoiceTotals({ items, taxRate });
  const { total } = totals;

  invoice['subTotal'] = totals.subTotal;
  invoice['taxTotal'] = totals.taxTotal;
  invoice['total'] = total;
  invoice['partsTotal'] = totals.partsTotal;
  invoice['items'] = totals.items;
  // If user explicitly marks the invoice as paid, honour it; otherwise derive from totals
  if (invoice.status === 'paid') {
    invoice['paymentStatus'] = 'paid';
  } else {
    invoice['paymentStatus'] = calculate.sub(total, discount) === 0 ? 'paid' : 'unpaid';
  }
  invoice['createdBy'] = adminId;

  // Auto-generate invoiceNumber in INV-YYYYMM-XXX format
  const invoiceDate = new Date(invoice.date) || new Date();
  const year = invoiceDate.getFullYear();
  const month = String(invoiceDate.getMonth() + 1).padStart(2, '0');
  const monthPrefix = `INV-${year}${month}`;

  const lastInvoice = await Model.findOne({
    invoiceNumber: new RegExp(`^${monthPrefix}`),
    removed: false,
  }).sort({ invoiceNumber: -1 });

  let seq = 1;
  if (lastInvoice?.invoiceNumber) {
    const parts = lastInvoice.invoiceNumber.split('-');
    const lastSeq = parseInt(parts[2], 10);
    if (!isNaN(lastSeq)) seq = lastSeq + 1;
  }

  invoice['invoiceNumber'] = `${monthPrefix}-${String(seq).padStart(3, '0')}`;
  invoice['number'] = seq;
  invoice['year'] = year;

  const result = await new Model(invoice).save();
  const fileId = 'invoice-' + result._id + '.pdf';
  await Model.findOneAndUpdate({ _id: result._id }, { pdf: fileId }, { new: true }).exec();

  // If the invoice was settled at creation time, record the matching payment so
  // the revenue is captured by the P&L dashboard (which sums Payment records).
  if (invoice.status === 'paid') {
    await recordInvoicePayment({ invoice: result, adminId });
  }

  return Model.findOne({ _id: result._id });
};

module.exports = createInvoiceRecord;
