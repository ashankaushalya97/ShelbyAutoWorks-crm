const { isAdminRole } = require('./roles');

// Once an invoice has been sent to the customer or money has been taken against
// it, only an admin may change or delete it (spec §2: mechanic permissions).
const LOCKED_STATUSES = ['sent', 'paid'];
const LOCKED_PAYMENT_STATUSES = ['paid', 'partially'];

const isInvoiceLocked = (invoice) =>
  LOCKED_STATUSES.includes(invoice.status) ||
  LOCKED_PAYMENT_STATUSES.includes(invoice.paymentStatus);

const canModifyInvoice = (role, invoice) => isAdminRole(role) || !isInvoiceLocked(invoice);

module.exports = { isInvoiceLocked, canModifyInvoice };
