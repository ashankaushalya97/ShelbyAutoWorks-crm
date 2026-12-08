// UI mirror of the backend rules in backend/src/routes/appRoutes/appApi.js and
// backend/src/utils/invoiceLock.js. The backend is the source of truth; these
// only hide actions a mechanic would be refused anyway.

// Entities a mechanic may create/edit but not delete
const ADMIN_ONLY_DELETE = ['invoice', 'expense'];

const LOCKED_STATUSES = ['sent', 'paid'];
const LOCKED_PAYMENT_STATUSES = ['paid', 'partially'];

export const isInvoiceLocked = (invoice = {}) =>
  LOCKED_STATUSES.includes(invoice.status) ||
  LOCKED_PAYMENT_STATUSES.includes(invoice.paymentStatus);

export const canDelete = (isAdmin, entity) =>
  isAdmin || !ADMIN_ONLY_DELETE.includes(entity?.toLowerCase());

export const canEdit = (isAdmin, entity, record) =>
  isAdmin || entity?.toLowerCase() !== 'invoice' || !isInvoiceLocked(record);
