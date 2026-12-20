const Joi = require('joi');
const mongoose = require('mongoose');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const { calculate } = require('@/helpers');
const { canTransition, nextJobNumber } = require('./jobRules');
const createInvoiceRecord = require('@/controllers/appControllers/invoiceController/createInvoiceRecord');

const methods = createCRUDController('Job');

const Job = () => mongoose.model('Job');

const ACTIVE_STATUSES = ['open', 'waiting_parts', 'completed'];

const fail = (res, code, message) =>
  res.status(code).json({ success: false, result: null, message });

const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const servicesTotal = (services = []) =>
  services.reduce((sum, s) => calculate.add(sum, calculate.multiply(s.quantity ?? 1, s.price)), 0);

const sumAmounts = (bills) => bills.reduce((sum, b) => calculate.add(sum, b.amount), 0);

// Adds servicesTotal, and the outside-part totals from the job's vendor bills
// (partsTotal, unsettledTotal). With includeBills, also the bills themselves.
const withTotals = async (jobs, { includeBills = false } = {}) => {
  const list = Array.isArray(jobs) ? jobs : [jobs];
  const bills = await mongoose
    .model('VendorBill')
    .find({ job: { $in: list.map((j) => j._id) }, removed: false })
    .sort({ billDate: 1, created: 1, _id: 1 })
    .lean();

  const result = list.map((job) => {
    const own = bills.filter((b) => String(b.job) === String(job._id));
    return {
      ...job.toObject(),
      servicesTotal: servicesTotal(job.services),
      partsTotal: sumAmounts(own),
      unsettledTotal: sumAmounts(own.filter((b) => b.status === 'unsettled')),
      ...(includeBills && { vendorBills: own }),
    };
  });
  return Array.isArray(jobs) ? result : result[0];
};

const serviceSchema = Joi.object({
  _id: Joi.string().optional(),
  name: Joi.string().trim().required(),
  description: Joi.string().trim().allow('').optional(),
  quantity: Joi.number().min(1).default(1),
  price: Joi.number().min(0).required(),
});

const createSchema = Joi.object({
  client: Joi.string().required(),
  vehicle: Joi.string().required(),
  mileage: Joi.number().min(0).optional(),
  complaint: Joi.string().trim().allow('').optional(),
  notes: Joi.string().trim().allow('').optional(),
  services: Joi.array().items(serviceSchema).default([]),
});

const updateSchema = Joi.object({
  status: Joi.string().optional(),
  mileage: Joi.number().min(0).allow(null).optional(),
  complaint: Joi.string().trim().allow('').optional(),
  notes: Joi.string().trim().allow('').optional(),
  services: Joi.array().items(serviceSchema).optional(),
}).min(1);

const validate = (schema, body) => {
  const { error, value } = schema.validate(body, { stripUnknown: true });
  return { error: error?.details[0]?.message, value };
};

const findJob = (id) =>
  mongoose.isValidObjectId(id) ? Job().findOne({ _id: id, removed: false }) : null;

methods.create = async (req, res) => {
  const { error, value } = validate(createSchema, req.body);
  if (error) return fail(res, 400, error);

  if (!mongoose.isValidObjectId(value.client) || !mongoose.isValidObjectId(value.vehicle)) {
    return fail(res, 400, 'Choose a customer and one of their vehicles.');
  }
  const vehicle = await mongoose
    .model('Vehicle')
    .findOne({ _id: value.vehicle, removed: false })
    .lean();
  if (!vehicle) return fail(res, 400, 'Vehicle not found.');
  const vehicleOwner = vehicle.customer?._id || vehicle.customer;
  if (String(vehicleOwner) !== String(value.client)) {
    return fail(res, 400, 'This vehicle belongs to a different customer.');
  }

  // Retry on the rare clash when two jobs are opened at the same moment
  for (let attempt = 0; ; attempt++) {
    const now = new Date();
    const prefix = nextJobNumber(null, now).slice(0, -4); // 'JOB-YYYYMM'
    const numbers = await Job()
      .find({ jobNumber: new RegExp(`^${prefix}-`) }, { jobNumber: 1 })
      .lean();
    const last = numbers
      .map((j) => j.jobNumber)
      .sort((a, b) => parseInt(a.split('-')[2], 10) - parseInt(b.split('-')[2], 10))
      .pop();
    try {
      const job = await new (Job())({
        ...value,
        jobNumber: nextJobNumber(last || null, now),
        status: 'open',
        createdBy: req.admin._id,
      }).save();
      const saved = await Job().findById(job._id);
      return res
        .status(200)
        .json({ success: true, result: await withTotals(saved), message: 'Job opened' });
    } catch (e) {
      if (e.code !== 11000 || attempt >= 4) throw e;
    }
  }
};

methods.update = async (req, res) => {
  const { error, value: changes } = validate(updateSchema, req.body);
  if (error) return fail(res, 400, error);

  const job = await findJob(req.params.id);
  if (!job) return fail(res, 404, 'Job not found.');

  if (['billed', 'cancelled'].includes(job.status)) {
    return fail(res, 400, `This job is ${job.status} and can no longer be changed.`);
  }

  if (changes.status !== undefined && changes.status !== job.status) {
    if (!canTransition(job.status, changes.status)) {
      return fail(res, 400, `A job can't go from ${job.status} to ${changes.status}.`);
    }
    if (
      changes.status === 'cancelled' &&
      (await mongoose.model('VendorBill').exists({ job: job._id, removed: false }))
    ) {
      return fail(res, 400, 'Remove the outside parts from this job before cancelling it.');
    }
    if (changes.status === 'completed') changes.completedAt = new Date();
    if (job.status === 'completed') changes.completedAt = null;
  } else {
    delete changes.status;
  }

  changes.updated = new Date();
  const updated = await Job().findOneAndUpdate({ _id: job._id }, { $set: changes }, { new: true });
  return res
    .status(200)
    .json({ success: true, result: await withTotals(updated), message: 'Job updated' });
};

methods.delete = async (req, res) => {
  const job = await findJob(req.params.id);
  if (!job) return fail(res, 404, 'Job not found.');
  if (job.status === 'billed') return fail(res, 400, "A billed job can't be deleted.");
  // Deleting it would leave its shop credit bills pointing at a job that no longer exists
  if (await mongoose.model('VendorBill').exists({ job: job._id, removed: false })) {
    return fail(res, 400, 'Remove the outside parts from this job before deleting it.');
  }

  await Job().updateOne({ _id: job._id }, { $set: { removed: true, updated: new Date() } });
  return res.status(200).json({ success: true, result: { _id: job._id }, message: 'Job deleted' });
};

methods.read = async (req, res) => {
  const job = await findJob(req.params.id);
  if (!job) return fail(res, 404, 'Job not found.');
  return res
    .status(200)
    .json({ success: true, result: await withTotals(job, { includeBills: true }), message: 'Job' });
};

// ?status=open,waiting_parts (default: active jobs) &vehicle=<id> &q=<job no / plate / customer>
methods.list = async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.items, 10) || 50;

  const statuses =
    typeof req.query.status === 'string' && req.query.status
      ? req.query.status.split(',')
      : ACTIVE_STATUSES;
  const query = { removed: false, status: { $in: statuses } };

  if (typeof req.query.vehicle === 'string' && mongoose.isValidObjectId(req.query.vehicle)) {
    query.vehicle = req.query.vehicle;
  }

  if (typeof req.query.q === 'string' && req.query.q.trim()) {
    const pattern = new RegExp(escapeRegex(req.query.q.trim()), 'i');
    const [vehicles, clients] = await Promise.all([
      mongoose.model('Vehicle').find({ licensePlate: pattern }, { _id: 1 }).lean(),
      mongoose.model('Client').find({ name: pattern }, { _id: 1 }).lean(),
    ]);
    query.$or = [
      { jobNumber: pattern },
      { vehicle: { $in: vehicles.map((v) => v._id) } },
      { client: { $in: clients.map((c) => c._id) } },
    ];
  }

  const [found, count] = await Promise.all([
    Job()
      .find(query)
      .sort({ created: -1, _id: -1 })
      .skip(page * limit - limit)
      .limit(limit),
    Job().countDocuments(query),
  ]);

  return res.status(200).json({
    success: true,
    result: await withTotals(found),
    pagination: { page, pages: Math.ceil(count / limit), count },
    message: count ? 'Jobs' : 'No jobs',
  });
};

// One bill per job: services, then outside parts at cost. The job is claimed
// (completed → billed) before the invoice is created, so a double click or a
// retry can never produce a second bill.
methods.bill = async (req, res) => {
  const job = await findJob(req.params.id);
  if (!job) return fail(res, 404, 'Job not found.');
  if (job.status === 'billed' || job.invoice) {
    return fail(res, 409, 'This job has already been billed.');
  }
  if (job.status !== 'completed') {
    return fail(res, 400, 'Mark the job completed before creating its bill.');
  }

  const claimed = await Job().findOneAndUpdate(
    { _id: job._id, status: 'completed', invoice: null, removed: false },
    { $set: { status: 'billed', updated: new Date() } },
    { new: true }
  );
  if (!claimed) return fail(res, 409, 'This job has already been billed.');

  try {
    const parts = await mongoose
      .model('VendorBill')
      .find({ job: job._id, removed: false })
      .sort({ billDate: 1, created: 1, _id: 1 })
      .lean();

    const items = [
      ...job.services.map((s) => ({
        kind: 'service',
        itemName: s.name,
        description: s.description || '',
        quantity: s.quantity ?? 1,
        price: s.price,
      })),
      ...parts.map((p) => ({
        kind: 'part',
        itemName: p.description,
        description: `Supplied by ${p.vendor}`,
        quantity: 1,
        price: p.amount,
      })),
    ];

    const today = new Date();
    const due = new Date(today);
    due.setDate(due.getDate() + 30);

    const invoice = await createInvoiceRecord({
      body: {
        client: job.client._id,
        vehicle: job.vehicle._id,
        job: job._id,
        date: today,
        expiredDate: due,
        status: 'draft',
        taxRate: 0,
        discount: 0,
        notes: job.notes || '',
        items,
      },
      adminId: req.admin._id,
    });

    await Job().updateOne({ _id: job._id }, { $set: { invoice: invoice._id } });
    return res.status(200).json({ success: true, result: invoice, message: 'Bill created' });
  } catch (e) {
    // Release the claim so the bill can be created again
    await Job().updateOne({ _id: job._id, invoice: null }, { $set: { status: 'completed' } });
    throw e;
  }
};

module.exports = methods;
