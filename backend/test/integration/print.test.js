// Integration tests for the printed garage bill (HTML from invoiceController.printPdf).
// Skipped unless TEST_DATABASE is set — see money.test.js for how to run.
require('module-alias/register');
const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const mongoose = require('mongoose');
const { globSync } = require('glob');

const TEST_DATABASE = process.env.TEST_DATABASE;

describe('printed bill integration', { skip: !TEST_DATABASE && 'TEST_DATABASE not set' }, () => {
  let printPdf, printQuote, Invoice, Quote, Job;
  let client, vehicle;

  const print = (id, fn = printPdf) =>
    new Promise((resolve, reject) => {
      const res = {
        setHeader() {},
        status(code) {
          this.code = code;
          return this;
        },
        json(body) {
          resolve({ code: this.code, body });
        },
        send(html) {
          resolve({ code: this.code || 200, html });
        },
      };
      Promise.resolve(fn({ params: { id: String(id) }, query: {} }, res)).catch(reject);
    });

  // Text content only, whitespace collapsed, so assertions don't depend on markup
  const text = (html) =>
    html
      .replace(/<style[\s\S]*?<\/style>/g, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ');

  const invoiceDoc = (extra) => ({
    number: 1,
    year: 2026,
    invoiceNumber: 'INV-202612-001',
    date: new Date('2026-12-19'),
    expiredDate: new Date('2027-01-18'),
    client,
    vehicle,
    status: 'draft',
    paymentStatus: 'unpaid',
    createdBy: new mongoose.Types.ObjectId(),
    currency: 'LKR',
    removed: false,
    ...extra,
  });

  before(async () => {
    for (const f of globSync('./src/models/**/*.js')) require(path.resolve(f));
    printPdf = require('@/controllers/appControllers/invoiceController').printPdf;
    printQuote = require('@/controllers/appControllers/quoteController').printPdf;
    Invoice = mongoose.model('Invoice');
    Quote = mongoose.model('Quote');
    Job = mongoose.model('Job');
    await mongoose.connect(TEST_DATABASE, { dbName: 'shelby-test-print' });
  });

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    const db = mongoose.connection.db;
    client = (
      await db.collection('clients').insertOne({
        name: 'Kamal Perera',
        firstName: 'Kamal',
        lastName: 'Perera',
        phone: '0771234567',
        removed: false,
        enabled: true,
      })
    ).insertedId;
    vehicle = (
      await db.collection('vehicles').insertOne({
        customer: client,
        make: 'Toyota',
        model: 'Hilux',
        year: 2019,
        licensePlate: 'CAB-1234',
        removed: false,
        enabled: true,
      })
    ).insertedId;
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  const jobBill = async () => {
    const job = await Job.create({
      jobNumber: 'JOB-202612-004',
      client,
      vehicle,
      status: 'billed',
      mileage: 84200,
      complaint: 'Grinding noise when braking',
    });
    const invoice = await Invoice.create(
      invoiceDoc({
        job: job._id,
        items: [
          { kind: 'service', itemName: 'Brake service', quantity: 1, price: 4500, total: 4500 },
          {
            kind: 'part',
            itemName: 'Front brake pads',
            description: 'Supplied by Lanka Auto Parts',
            quantity: 1,
            price: 12500,
            total: 12500,
          },
        ],
        subTotal: 17000,
        total: 17000,
        partsTotal: 12500,
      })
    );
    return invoice._id;
  };

  test('job bill shows job no, mileage and complaint', async () => {
    const { html } = await print(await jobBill());
    const t = text(html);
    assert.match(t, /Job No\.: JOB-202612-004/);
    assert.match(t, /Mileage: 84,200 km/);
    assert.match(t, /Complaint: Grinding noise when braking/);
  });

  test('job bill splits Services and Parts with subtotals', async () => {
    const { html } = await print(await jobBill());
    const t = text(html);
    assert.match(t, /Services .*Brake service.*Services subtotal LKR 4,500\.00/);
    assert.match(t, /Parts .*Front brake pads.*Parts subtotal LKR 12,500\.00/);
    assert.match(t, /TOTAL LKR 17,000\.00/);
    assert.ok(t.indexOf('Brake service') < t.indexOf('Front brake pads'));
  });

  test('standalone bill prints as before', async () => {
    const invoice = await Invoice.create(
      invoiceDoc({
        items: [{ itemName: 'Oil change', quantity: 2, price: 2500, total: 5000 }],
        subTotal: 5000,
        total: 5000,
      })
    );
    const t = text((await print(invoice._id)).html);
    assert.match(t, /Oil change/);
    assert.match(t, /TOTAL LKR 5,000\.00/);
    assert.doesNotMatch(t, /Job No\./);
    assert.doesNotMatch(t, /Services subtotal|Parts subtotal/);
  });

  test('quotation prints like the bill, titled Quotation with a valid-until date', async () => {
    const quote = await Quote.create({
      number: 3,
      year: 2026,
      date: new Date('2026-12-21'),
      expiredDate: new Date('2027-01-20'),
      client,
      items: [{ itemName: 'Full service', quantity: 1, price: 18000, total: 18000 }],
      subTotal: 18000,
      taxTotal: 0,
      total: 18000,
      notes: 'Parts extra if needed',
      createdBy: new mongoose.Types.ObjectId(),
      currency: 'LKR',
    });
    const { code, html } = await print(quote._id, printQuote);
    const t = text(html);
    assert.equal(code, 200);
    assert.match(html, /<title>Quotation #3\/2026/);
    assert.match(t, /Quotation #3\/2026/);
    assert.match(t, /Kamal Perera/);
    assert.match(t, /Full service/);
    assert.match(t, /Valid until: 20\/01\/2027/);
    assert.match(t, /TOTAL LKR 18,000\.00/);
    assert.match(t, /Parts extra if needed/);
    assert.doesNotMatch(t, /Invoice|Bill To|Status:/);
  });

  test('printing a missing quotation is a 404', async () => {
    const { code } = await print(new mongoose.Types.ObjectId(), printQuote);
    assert.equal(code, 404);
  });
});
