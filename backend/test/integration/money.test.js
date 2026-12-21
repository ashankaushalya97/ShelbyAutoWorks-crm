// Integration tests for the money paths against a real MongoDB.
// Skipped unless TEST_DATABASE is set — point it at a throwaway database,
// never at the live one: every test drops the database it runs on.
//   mongod --dbpath /tmp/shelby-test --port 27099 --fork --logpath /tmp/shelby-test.log
//   TEST_DATABASE=mongodb://127.0.0.1:27099 npm test   (each file uses its own database)
require('module-alias/register');
const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const mongoose = require('mongoose');
const { globSync } = require('glob');

const TEST_DATABASE = process.env.TEST_DATABASE;

describe('money integration', { skip: !TEST_DATABASE && 'TEST_DATABASE not set' }, () => {
  let Invoice, Payment, Expense, invoiceUpdate, invoiceCreate, pnl, expense, payments;

  const call = (fn, req) =>
    new Promise((resolve, reject) => {
      const res = {
        status(code) {
          this.code = code;
          return this;
        },
        json(body) {
          resolve({ code: this.code, body });
        },
      };
      Promise.resolve(fn(req, res)).catch(reject);
    });

  before(async () => {
    for (const f of globSync('./src/models/**/*.js')) require(path.resolve(f));
    invoiceUpdate = require('@/controllers/appControllers/invoiceController').update;
    invoiceCreate = require('@/controllers/appControllers/invoiceController').create;
    pnl = require('@/controllers/appControllers/dashboardController').pnl;
    payments = require('@/controllers/appControllers/paymentController');
    expense = require('@/controllers/appControllers/expenseController');
    Invoice = mongoose.model('Invoice');
    Payment = mongoose.model('Payment');
    Expense = mongoose.model('Expense');
    // Own database per file — test files run in parallel and each drops its database
    await mongoose.connect(TEST_DATABASE, { dbName: 'shelby-test-money' });
  });

  beforeEach(() => mongoose.connection.dropDatabase());

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  describe('invoice update', () => {
    const mechanic = { _id: new mongoose.Types.ObjectId(), role: 'mechanic' };
    const admin = { _id: new mongoose.Types.ObjectId(), role: 'admin' };
    const clientId = new mongoose.Types.ObjectId();
    let invoiceId;

    const body = (status, price = 2500) => ({
      client: String(clientId),
      status,
      date: '2026-03-05',
      expiredDate: '2026-04-05',
      items: [{ itemName: 'Oil change', quantity: 2, price, total: 0 }],
      taxRate: 0,
      discount: 0,
    });
    const update = (user, b, id = invoiceId) =>
      call(invoiceUpdate, { params: { id: String(id) }, body: b, admin: user });

    beforeEach(async () => {
      await mongoose.connection
        .collection('clients')
        .insertOne({ _id: clientId, name: 'Kamal', removed: false, enabled: true });
      ({ insertedId: invoiceId } = await Invoice.collection.insertOne({
        number: 1,
        year: 2026,
        date: new Date('2026-03-05'),
        expiredDate: new Date('2026-04-05'),
        client: clientId,
        status: 'draft',
        paymentStatus: 'unpaid',
        credit: 0,
        discount: 0,
        items: [],
        subTotal: 0,
        total: 0,
        payment: [],
        removed: false,
        currency: 'LKR',
      }));
    });

    test('marking paid records one Payment for the balance, dated to the invoice', async () => {
      assert.equal((await update(mechanic, body('paid'))).code, 200);

      const invoice = await Invoice.findById(invoiceId).lean();
      const payments = await Payment.find({ invoice: invoiceId }).lean();
      assert.equal(invoice.paymentStatus, 'paid');
      assert.equal(invoice.credit, 5000);
      assert.deepEqual(
        payments.map((p) => [p.amount, p.date]),
        [[5000, new Date('2026-03-05')]]
      );
    });

    test('re-saving a paid invoice does not record a second payment', async () => {
      await update(admin, body('paid'));
      await update(admin, body('paid'));
      assert.equal(await Payment.countDocuments({ invoice: invoiceId }), 1);
    });

    test('raising the price of a paid invoice records only the difference', async () => {
      await update(admin, body('paid', 2500));
      await update(admin, body('paid', 3000));
      const payments = await Payment.find({ invoice: invoiceId }).sort({ number: 1 }).lean();
      assert.deepEqual(
        payments.map((p) => p.amount),
        [5000, 1000]
      );
    });

    test('mechanic is refused on sent or paid invoices; nothing changes', async () => {
      await update(admin, body('paid'));
      assert.equal((await update(mechanic, body('paid', 1))).code, 403);
      assert.equal((await Invoice.findById(invoiceId).lean()).total, 5000);

      await Invoice.collection.updateOne(
        { _id: invoiceId },
        { $set: { status: 'sent', paymentStatus: 'unpaid' } }
      );
      assert.equal((await update(mechanic, body('sent'))).code, 403);
    });

    test('missing invoice → 404', async () => {
      const r = await update(admin, body('draft'), new mongoose.Types.ObjectId());
      assert.equal(r.code, 404);
    });

    const mixedItems = () => [
      { itemName: 'Brake service', quantity: 1, price: 4500, total: 0, kind: 'service' },
      { itemName: 'Front brake pads', quantity: 1, price: 12500, total: 0, kind: 'part' },
    ];

    test('create stores partsTotal and kinds', async () => {
      const r = await call(invoiceCreate, {
        body: { ...body('draft'), items: mixedItems() },
        admin,
      });
      assert.equal(r.code, 200);
      const saved = await Invoice.findById(r.body.result._id).lean();
      assert.equal(saved.total, 17000);
      assert.equal(saved.partsTotal, 12500);
      assert.deepEqual(
        saved.items.map((i) => i.kind),
        ['service', 'part']
      );
    });

    test('update keeps kind and partsTotal', async () => {
      assert.equal((await update(admin, { ...body('draft'), items: mixedItems() })).code, 200);
      const saved = await Invoice.findById(invoiceId).lean();
      assert.equal(saved.partsTotal, 12500);
      assert.deepEqual(
        saved.items.map((i) => i.kind),
        ['service', 'part']
      );
    });
  });

  describe('P&L and expenses', () => {
    const at = (y, m, day, h = 12) => new Date(y, m - 1, day, h);

    beforeEach(async () => {
      const payments = [
        [at(2026, 3, 1, 0), 1000], // first instant of March
        [at(2026, 3, 31, 23), 250.55],
        [at(2026, 4, 1, 0), 99999], // April — excluded from March
        [at(2025, 12, 31, 23), 0.1],
        [at(2026, 1, 1, 0), 0.2],
        [at(2025, 9, 30, 23), 777], // before the 6-month window
      ];
      await Payment.collection.insertMany([
        ...payments.map(([date, amount], i) => ({ number: i, date, amount, removed: false })),
        { number: 99, date: at(2026, 3, 10), amount: 5000, removed: true },
      ]);
      await Expense.insertMany([
        { date: at(2026, 3, 5), amount: 300, category: 'parts', description: 'Brake pads' },
        { date: at(2026, 3, 20), amount: 15000, category: 'salary', description: 'Trainee March' },
        {
          date: at(2026, 2, 28, 23),
          amount: 120.25,
          category: 'tools',
          description: 'Spanner (set)',
        },
        { date: at(2026, 4, 1, 0), amount: 50, category: 'other', description: 'April' },
        { date: at(2026, 3, 6), amount: 9999, category: 'parts', description: 'x', removed: true },
      ]);
    });

    test('pnl totals, split and 6-month trend', async () => {
      const { code, body } = await call(pnl, {
        query: { month: '2026-03' },
        admin: { role: 'admin' },
      });
      assert.equal(code, 200);
      const r = body.result;
      assert.equal(r.totalRevenue, 1250.55);
      assert.equal(r.totalExpenses, 15300);
      assert.equal(r.netProfit, -14049.45);
      assert.equal(r.mechanicShare, -7024.72); // currency.js rounds half-cents up (toward +∞)
      assert.deepEqual(
        r.trend.map((t) => [t.month, t.revenue, t.expenses]),
        [
          ['2025-10', 0, 0],
          ['2025-11', 0, 0],
          ['2025-12', 0.1, 0],
          ['2026-01', 0.2, 0],
          ['2026-02', 0, 120.25],
          ['2026-03', 1250.55, 15300],
        ]
      );
    });

    test('pnl rejects a malformed month', async () => {
      assert.equal(
        (await call(pnl, { query: { month: '2026-13' }, admin: { role: 'admin' } })).code,
        400
      );
    });

    test('expense summary follows month/category filters', async () => {
      const sum = async (query) => (await call(expense.summary, { query })).body.result;
      assert.deepEqual(await sum({ month: '2026-03' }), { total: 15300, count: 2 });
      assert.deepEqual(await sum({ month: '2026-03', category: 'parts' }), {
        total: 300,
        count: 1,
      });
      assert.deepEqual(await sum({}), { total: 15470.25, count: 4 });
    });

    test('expense list: filters, newest first, safe search, pagination', async () => {
      const list = async (query) => (await call(expense.list, { query })).body;
      const march = await list({ month: '2026-03' });
      assert.deepEqual(
        march.result.map((e) => e.description),
        ['Trainee March', 'Brake pads']
      );
      assert.equal((await list({ q: '(set' })).result.length, 1);
      assert.equal((await list({ category: { $ne: 'x' } })).result.length, 4);
      const page2 = await list({ items: '1', page: '2' });
      assert.equal(page2.result.length, 1);
      assert.equal(page2.pagination.count, 4);
    });
  });

  describe('P&L with job bills (outside parts excluded)', () => {
    const at = (y, m, day) => new Date(y, m - 1, day, 12);
    let invoiceId;

    beforeEach(async () => {
      // Job bill: services 4500 + outside parts 12500 = 17000
      ({ insertedId: invoiceId } = await Invoice.collection.insertOne({
        total: 17000,
        discount: 0,
        partsTotal: 12500,
        removed: false,
      }));
    });

    const pay = (amount, date) =>
      Payment.collection.insertOne({ invoice: invoiceId, amount, date, removed: false });
    const month = async (m) =>
      (await call(pnl, { query: { month: m }, admin: { role: 'admin' } })).body.result;

    test('job bill fully paid counts only services', async () => {
      await pay(17000, at(2026, 3, 10));
      const r = await month('2026-03');
      assert.equal(r.totalRevenue, 4500);
      assert.equal(r.netProfit, 4500);
      assert.equal(r.mechanicShare, 2250);
    });

    test('partial then full payment', async () => {
      await pay(8500, at(2026, 3, 10));
      await pay(8500, at(2026, 4, 2));
      const april = await month('2026-04');
      assert.equal(april.totalRevenue, 2250);
      assert.deepEqual(
        april.trend.slice(-2).map((t) => [t.month, t.revenue]),
        [
          ['2026-03', 2250],
          ['2026-04', 2250],
        ]
      );
    });

    test('payments on ordinary bills still count in full', async () => {
      const { insertedId: plain } = await Invoice.collection.insertOne({
        total: 3000,
        discount: 0,
        removed: false,
      });
      await Payment.collection.insertOne({
        invoice: plain,
        amount: 3000,
        date: at(2026, 3, 12),
        removed: false,
      });
      await pay(17000, at(2026, 3, 10));
      assert.equal((await month('2026-03')).totalRevenue, 7500);
    });

    test("vendor bills don't affect expenses or profit", async () => {
      await pay(17000, at(2026, 3, 10));
      await mongoose.model('VendorBill').create({
        job: new mongoose.Types.ObjectId(),
        vendor: 'Lanka Auto Parts',
        description: 'Front brake pads',
        amount: 12500,
        billDate: at(2026, 3, 9),
      });
      const r = await month('2026-03');
      assert.equal(r.totalExpenses, 0);
      assert.equal(r.netProfit, 4500);
    });
  });

  describe('bill status follows payments', () => {
    const admin = { _id: new mongoose.Types.ObjectId(), role: 'admin' };
    let invoiceId, clientId;

    beforeEach(async () => {
      clientId = new mongoose.Types.ObjectId();
      ({ insertedId: invoiceId } = await Invoice.collection.insertOne({
        number: 1,
        year: 2026,
        client: clientId,
        date: new Date('2026-12-21'),
        expiredDate: new Date('2027-01-20'),
        status: 'pending',
        paymentStatus: 'unpaid',
        total: 5000,
        subTotal: 5000,
        discount: 0,
        credit: 0,
        payment: [],
        items: [{ itemName: 'Brake service', quantity: 1, price: 5000, total: 5000 }],
        currency: 'LKR',
        removed: false,
      }));
    });

    const pay = (amount) =>
      call(payments.create, {
        body: {
          invoice: String(invoiceId),
          client: String(clientId),
          number: 1,
          date: new Date('2026-12-21'),
          amount,
          currency: 'LKR',
        },
        admin,
      });
    const bill = () => Invoice.findById(invoiceId).lean();

    test('payments without a number are numbered automatically', async () => {
      const send = (amount) =>
        call(payments.create, {
          body: {
            invoice: String(invoiceId),
            client: String(clientId),
            date: new Date('2026-12-21'),
            amount,
            currency: 'LKR',
          },
          admin,
        });
      const first = await send(1000);
      const second = await send(1000);
      assert.equal(first.code, 200);
      assert.deepEqual([first.body.result.number, second.body.result.number], [1, 2]);
    });

    test('a part payment keeps the bill pending', async () => {
      assert.equal((await pay(2000)).code, 200);
      const b = await bill();
      assert.deepEqual([b.status, b.paymentStatus, b.credit], ['pending', 'partially', 2000]);
    });

    test('paying in full marks the bill paid', async () => {
      await pay(2000);
      await pay(3000);
      const b = await bill();
      assert.deepEqual([b.status, b.paymentStatus, b.credit], ['paid', 'paid', 5000]);
    });

    test('deleting a payment from a paid bill puts it back to pending', async () => {
      await pay(2000);
      const second = (await pay(3000)).body.result;
      assert.equal(
        (await call(payments.delete, { params: { id: String(second._id) }, admin })).code,
        200
      );
      const b = await bill();
      assert.deepEqual([b.status, b.paymentStatus, b.credit], ['pending', 'partially', 2000]);
    });

    test('reducing a payment on a paid bill puts it back to pending', async () => {
      const only = (await pay(5000)).body.result;
      assert.equal((await bill()).status, 'paid');
      const r = await call(payments.update, {
        params: { id: String(only._id) },
        body: { amount: 4000, number: 1, date: new Date('2026-12-21') },
        admin,
      });
      assert.equal(r.code, 200);
      const b = await bill();
      assert.deepEqual([b.status, b.paymentStatus], ['pending', 'partially']);
    });
  });

  describe('profit share is admin-only', () => {
    test('admins get the split; mechanics get totals without the split', async () => {
      const query = { month: '2026-03' };
      const asAdmin = (await call(pnl, { query, admin: { role: 'admin' } })).body.result;
      assert.equal(typeof asAdmin.mechanicShare, 'number');
      assert.equal(typeof asAdmin.partnerShare, 'number');

      const asMechanic = (await call(pnl, { query, admin: { role: 'mechanic' } })).body.result;
      assert.equal(asMechanic.mechanicShare, undefined);
      assert.equal(asMechanic.partnerShare, undefined);
      assert.equal(typeof asMechanic.netProfit, 'number');
      assert.equal(typeof asMechanic.totalRevenue, 'number');
    });
  });
});
