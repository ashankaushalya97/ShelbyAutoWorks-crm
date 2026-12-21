const mongoose = require('mongoose');
const renderGarageDoc = require('@/pdf/renderGarageDoc');

// Printable quotation — same branded layout as the printed bill
const printPdf = async (req, res) => {
  const quote = await mongoose
    .model('Quote')
    .findOne({ _id: req.params.id, removed: false })
    .populate('client')
    .exec();

  if (!quote) {
    return res.status(404).json({ success: false, result: null, message: 'Quotation not found' });
  }

  const html = await renderGarageDoc({ doc: 'quote', model: quote.toObject() });

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(html);
};

module.exports = printPdf;
