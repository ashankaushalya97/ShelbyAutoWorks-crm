const mongoose = require('mongoose');

const Model = mongoose.model('Invoice');

const custom = require('@/controllers/pdfController');

const { calculate } = require('@/helpers');
const schema = require('./schemaValidate');
const recordInvoicePayment = require('./recordInvoicePayment');
const { canModifyInvoice } = require('@/utils/invoiceLock');

const update = async (req, res) => {
  let body = req.body;

  const { error, value } = schema.validate(body);
  if (error) {
    const { details } = error;
    return res.status(400).json({
      success: false,
      result: null,
      message: details[0]?.message,
    });
  }

  const previousInvoice = await Model.findOne({
    _id: req.params.id,
    removed: false,
  });

  if (!previousInvoice) {
    return res.status(404).json({
      success: false,
      result: null,
      message: 'No document found ',
    });
  }

  if (!canModifyInvoice(req.admin.role, previousInvoice)) {
    return res.status(403).json({
      success: false,
      result: null,
      message: 'This invoice has been sent or paid. Only an admin can edit it.',
    });
  }

  const { credit } = previousInvoice;

  const { items = [], taxRate = 0, discount = 0 } = req.body;

  if (items.length === 0) {
    return res.status(400).json({
      success: false,
      result: null,
      message: 'Items cannot be empty',
    });
  }

  // default
  let subTotal = 0;
  let taxTotal = 0;
  let total = 0;

  //Calculate the items array with subTotal, total, taxTotal
  items.map((item) => {
    let total = calculate.multiply(item['quantity'], item['price']);
    //sub total
    subTotal = calculate.add(subTotal, total);
    //item total
    item['total'] = total;
  });
  taxTotal = calculate.multiply(subTotal, taxRate / 100);
  total = calculate.add(subTotal, taxTotal);

  body['subTotal'] = subTotal;
  body['taxTotal'] = taxTotal;
  body['total'] = total;
  body['items'] = items;
  body['pdf'] = 'invoice-' + req.params.id + '.pdf';
  if (body.hasOwnProperty('currency')) {
    delete body.currency;
  }
  // Find document by id and updates with the required fields

  // If user explicitly marks status as paid, honour it; otherwise derive from credit/totals
  if (body.status === 'paid') {
    body['paymentStatus'] = 'paid';
  } else if (body.status === 'cancelled' || body.status === 'refunded') {
    body['paymentStatus'] = 'unpaid';
  } else {
    body['paymentStatus'] =
      calculate.sub(total, discount) === credit ? 'paid' : credit > 0 ? 'partially' : 'unpaid';
  }

  const result = await Model.findOneAndUpdate({ _id: req.params.id, removed: false }, body, {
    new: true, // return the new result instead of the old one
  }).exec();

  // If this update marks the invoice paid, record the outstanding balance as a
  // Payment so the revenue is captured by the P&L dashboard. Idempotent — only
  // the amount needed to reach fully paid is recorded.
  if (body.status === 'paid') {
    await recordInvoicePayment({ invoice: result, adminId: req.admin._id });
  }

  const finalInvoice = await Model.findOne({ _id: req.params.id, removed: false });

  // Returning successfull response

  return res.status(200).json({
    success: true,
    result: finalInvoice,
    message: 'we update this document ',
  });
};

module.exports = update;
