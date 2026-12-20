const Joi = require('joi');
const mongoose = require('mongoose');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const { calculate } = require('@/helpers');

const methods = createCRUDController('VendorBill');

const VendorBill = () => mongoose.model('VendorBill');
const Job = () => mongoose.model('Job');

const fail = (res, code, message) =>
  res.status(code).json({ success: false, result: null, message });

const validate = (schema, body) => {
  const { error, value } = schema.validate(body, { stripUnknown: true });
  return { error: error?.details[0]?.message, value };
};

const findBill = (id) =>
  mongoose.isValidObjectId(id) ? VendorBill().findOne({ _id: id, removed: false }) : null;

// Parts can only be added or changed while the job is still being worked on
const editRefusal = (job) => {
  if (!job) return [404, 'Job not found.'];
  if (job.status === 'billed') return [400, 'This job is already billed.'];
  if (job.status === 'cancelled') return [400, 'This job is cancelled.'];
  return null;
};

const findJob = (id) =>
  mongoose.isValidObjectId(id)
    ? Job().findOne({ _id: id, removed: false }, { status: 1 }).lean({ autopopulate: false })
    : null;

const createSchema = Joi.object({
  job: Joi.string().required(),
  vendor: Joi.string().trim().required(),
  description: Joi.string().trim().required(),
  amount: Joi.number().greater(0).required(),
  billDate: Joi.date().optional(),
  reference: Joi.string().trim().allow('').optional(),
});

const updateSchema = Joi.object({
  vendor: Joi.string().trim().optional(),
  description: Joi.string().trim().optional(),
  amount: Joi.number().greater(0).optional(),
  billDate: Joi.date().optional(),
  reference: Joi.string().trim().allow('').optional(),
});

methods.create = async (req, res) => {
  const { error, value } = validate(createSchema, req.body);
  if (error) return fail(res, 400, error);

  const refusal = editRefusal(await findJob(value.job));
  if (refusal) return fail(res, ...refusal);

  const bill = await new (VendorBill())({ ...value, createdBy: req.admin._id }).save();
  return res.status(200).json({ success: true, result: bill, message: 'Part added' });
};

methods.update = async (req, res) => {
  // Settling has its own actions; `status` is stripped here
  const { error, value } = validate(updateSchema, req.body);
  if (error) return fail(res, 400, error);

  const bill = await findBill(req.params.id);
  if (!bill) return fail(res, 404, 'Vendor bill not found.');
  const refusal = editRefusal(await findJob(bill.job));
  if (refusal) return fail(res, ...refusal);

  const updated = await VendorBill().findOneAndUpdate(
    { _id: bill._id },
    { $set: { ...value, updated: new Date() } },
    { new: true }
  );
  return res.status(200).json({ success: true, result: updated, message: 'Part updated' });
};

methods.delete = async (req, res) => {
  const bill = await findBill(req.params.id);
  if (!bill) return fail(res, 404, 'Vendor bill not found.');
  const refusal = editRefusal(await findJob(bill.job));
  if (refusal) return fail(res, ...refusal);

  await VendorBill().updateOne({ _id: bill._id }, { $set: { removed: true, updated: new Date() } });
  return res
    .status(200)
    .json({ success: true, result: { _id: bill._id }, message: 'Part removed' });
};

// Paid in full to the shop. Allowed whatever the job status — shops are often paid after billing.
methods.settle = async (req, res) => {
  const bill = await findBill(req.params.id);
  if (!bill) return fail(res, 404, 'Vendor bill not found.');

  const updated = await VendorBill().findOneAndUpdate(
    { _id: bill._id },
    {
      $set: {
        status: 'settled',
        settledAt: new Date(),
        settledBy: req.admin._id,
        updated: new Date(),
      },
    },
    { new: true }
  );
  return res.status(200).json({ success: true, result: updated, message: 'Marked settled' });
};

// Admin-only (route guard): undo a settlement made by mistake
methods.unsettle = async (req, res) => {
  const bill = await findBill(req.params.id);
  if (!bill) return fail(res, 404, 'Vendor bill not found.');

  const updated = await VendorBill().findOneAndUpdate(
    { _id: bill._id },
    { $set: { status: 'unsettled', settledAt: null, settledBy: null, updated: new Date() } },
    { new: true }
  );
  return res.status(200).json({ success: true, result: updated, message: 'Marked unsettled' });
};

// ?status=unsettled (default) | settled | all  &vendor=  &job=  &from=  &to= (billDate)
const buildQuery = ({ status, vendor, job, from, to } = {}) => {
  const query = { removed: false };
  if (status === 'settled' || status === 'all') {
    if (status === 'settled') query.status = 'settled';
  } else {
    query.status = 'unsettled';
  }
  if (typeof vendor === 'string' && vendor) query.vendor = vendor;
  if (typeof job === 'string' && mongoose.isValidObjectId(job)) {
    query.job = new mongoose.Types.ObjectId(job);
  }
  const range = {};
  if (typeof from === 'string' && !isNaN(Date.parse(from))) range.$gte = new Date(from);
  if (typeof to === 'string' && !isNaN(Date.parse(to))) {
    const end = new Date(to);
    end.setDate(end.getDate() + 1); // inclusive of the whole 'to' day
    range.$lt = end;
  }
  if (Object.keys(range).length) query.billDate = range;
  return query;
};

methods.list = async (req, res) => {
  const bills = await VendorBill()
    .find(buildQuery(req.query))
    .sort({ billDate: -1, created: -1, _id: -1 })
    .populate({
      path: 'job',
      select: 'jobNumber status client vehicle invoice',
      populate: [
        { path: 'client', select: 'name phone' },
        { path: 'vehicle', select: 'licensePlate make model' },
      ],
    })
    .lean();

  const invoiceIds = bills.map((b) => b.job?.invoice).filter(Boolean);
  const invoices = await mongoose
    .model('Invoice')
    .find({ _id: { $in: invoiceIds } }, { paymentStatus: 1 })
    .lean({ autopopulate: false });
  const paid = new Set(
    invoices.filter((i) => i.paymentStatus === 'paid').map((i) => String(i._id))
  );

  const result = bills.map((b) => ({
    ...b,
    _id: String(b._id),
    customerPaid: Boolean(b.job?.invoice && paid.has(String(b.job.invoice))),
  }));

  return res.status(200).json({ success: true, result, message: 'Vendor bills' });
};

methods.summary = async (req, res) => {
  const query = { ...buildQuery(req.query), status: 'unsettled' };
  const byVendor = await VendorBill().aggregate([
    { $match: query },
    { $group: { _id: '$vendor', unsettledTotal: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $sort: { unsettledTotal: -1, _id: 1 } },
    { $project: { _id: 0, vendor: '$_id', unsettledTotal: 1, count: 1 } },
  ]);
  const unsettledTotal = byVendor.reduce((sum, v) => calculate.add(sum, v.unsettledTotal), 0);

  return res.status(200).json({
    success: true,
    result: { unsettledTotal, byVendor },
    message: 'Vendor bill summary',
  });
};

methods.vendors = async (req, res) => {
  const names = await VendorBill().distinct('vendor', { removed: false });
  return res.status(200).json({ success: true, result: names.sort(), message: 'Vendors' });
};

module.exports = methods;
