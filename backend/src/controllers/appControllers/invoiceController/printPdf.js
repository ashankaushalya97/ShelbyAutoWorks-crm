const mongoose = require('mongoose');
const { calculate } = require('@/helpers');
const renderGarageDoc = require('@/pdf/renderGarageDoc');

const printPdf = async (req, res) => {
  const Invoice = mongoose.model('Invoice');

  const invoice = await Invoice.findOne({ _id: req.params.id, removed: false })
    .populate('createdBy', 'name surname')
    .populate('client')
    .populate('vehicle')
    .populate({ path: 'job', select: 'jobNumber mileage complaint' })
    .exec();

  if (!invoice) {
    return res.status(404).json({ success: false, result: null, message: 'Invoice not found' });
  }

  // Job bills list services and outside parts separately, each with a subtotal
  const model = invoice.toObject();
  const items = model.items || [];
  const sumOf = (lines) => lines.reduce((sum, i) => calculate.add(sum, i.total), 0);
  const serviceItems = items.filter((i) => i.kind !== 'part');
  const partItems = items.filter((i) => i.kind === 'part');
  const sections =
    model.job || partItems.length
      ? [
          { title: 'Services', items: serviceItems, subtotal: sumOf(serviceItems) },
          { title: 'Parts', items: partItems, subtotal: sumOf(partItems) },
        ].filter((s) => s.items.length)
      : null;

  const html = await renderGarageDoc({ doc: 'invoice', model, sections });

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(html);
};

module.exports = printPdf;
