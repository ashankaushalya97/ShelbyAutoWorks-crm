// API shortcuts for preconditions shared by several specs.

// A completed job with the given services, billed → the invoice (with invoiceNumber)
async function billedJob(adminApi, run, services = [{ name: 'E2E Service', quantity: 1, price: 10000 }]) {
  const job = await adminApi.post('job/create', { client: run.customer._id, vehicle: run.vehicle._id, services });
  await adminApi.patch(`job/update/${job._id}`, { status: 'completed' });
  return adminApi.post(`job/bill/${job._id}`);
}

const defaultPaymentMode = async (adminApi) => {
  const modes = await adminApi.get('paymentmode/listAll');
  return modes.find((m) => m.isDefault) || modes[0];
};

async function pay(adminApi, invoice, amount) {
  const mode = await defaultPaymentMode(adminApi);
  return adminApi.post('payment/create', {
    invoice: invoice._id,
    client: invoice.client?._id || invoice.client,
    amount,
    paymentMode: mode._id,
    date: new Date().toISOString(),
    currency: invoice.currency,
  });
}

const lkr = (n) => `LKR ${n.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

module.exports = { billedJob, pay, defaultPaymentMode, lkr };

async function quote(adminApi, run, items = [{ itemName: 'E2E Engine overhaul', quantity: 1, price: 85000 }]) {
  const now = new Date();
  const settings = await adminApi.get('setting/listAll');
  const last = settings.find((s) => s.settingKey === 'last_quote_number')?.settingValue || 0;
  return adminApi.post('quote/create', {
    client: run.customer._id,
    number: last + 1,
    year: now.getFullYear(),
    status: 'draft',
    date: now.toISOString(),
    expiredDate: new Date(now.getTime() + 14 * 864e5).toISOString(),
    items,
    taxRate: 0,
    currency: 'LKR',
  });
}

module.exports.quote = quote;
