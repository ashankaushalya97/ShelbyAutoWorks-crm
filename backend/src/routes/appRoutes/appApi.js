const express = require('express');
const { catchErrors } = require('@/handlers/errorHandlers');
const router = express.Router();

const appControllers = require('@/controllers/appControllers');
const { routesList } = require('@/models/utils');
const requireRole = require('@/controllers/middlewaresControllers/createAuthMiddleware/requireRole');

const adminGuard = requireRole(['admin']);

// staff and shop settings: writes are admin-only (reads stay open — mechanics
// need tax rates and payment modes when invoicing and recording payments)
const ADMIN_ONLY_FULL = ['staff', 'paymentmode', 'taxes'];
// mechanic cannot delete these
const ADMIN_ONLY_DELETE = ['invoice', 'expense', 'job', 'vendorbill'];

const routerApp = (entity, controller) => {
  const fullGuard = ADMIN_ONLY_FULL.includes(entity);
  const deleteGuard = ADMIN_ONLY_DELETE.includes(entity);

  router
    .route(`/${entity}/create`)
    .post(...(fullGuard ? [adminGuard] : []), catchErrors(controller['create']));

  router.route(`/${entity}/read/:id`).get(catchErrors(controller['read']));

  router
    .route(`/${entity}/update/:id`)
    .patch(...(fullGuard ? [adminGuard] : []), catchErrors(controller['update']));

  router
    .route(`/${entity}/delete/:id`)
    .delete(...(fullGuard || deleteGuard ? [adminGuard] : []), catchErrors(controller['delete']));

  router.route(`/${entity}/search`).get(catchErrors(controller['search']));
  router.route(`/${entity}/list`).get(catchErrors(controller['list']));
  router.route(`/${entity}/listAll`).get(catchErrors(controller['listAll']));
  router.route(`/${entity}/filter`).get(catchErrors(controller['filter']));
  router.route(`/${entity}/summary`).get(catchErrors(controller['summary']));

  if (entity === 'invoice' || entity === 'quote' || entity === 'payment') {
    router.route(`/${entity}/mail`).post(catchErrors(controller['mail']));
  }
  if (entity === 'quote') {
    router.route(`/${entity}/convert/:id`).get(catchErrors(controller['convert']));
  }
};

routesList.forEach(({ entity, controllerName }) => {
  const controller = appControllers[controllerName];
  routerApp(entity, controller);
});

// P&L dashboard endpoint
const dashboardController = require('@/controllers/appControllers/dashboardController');
router.route('/dashboard/pnl').get(catchErrors(dashboardController.pnl));

// Printable garage bill and quotation — branded HTML for browser printing
router.route('/invoice/print/:id').get(catchErrors(appControllers['invoiceController'].printPdf));
router.route('/quote/print/:id').get(catchErrors(appControllers['quoteController'].printPdf));
// One bill per job (any role)
router.route('/job/bill/:id').post(catchErrors(appControllers['jobController'].bill));

// Vendor credit bills: anyone settles (paid in full to the shop); only admins undo it
const vendorBillController = appControllers['vendorBillController'];
router.route('/vendorbill/settle/:id').patch(catchErrors(vendorBillController.settle));
router
  .route('/vendorbill/unsettle/:id')
  .patch(adminGuard, catchErrors(vendorBillController.unsettle));
router.route('/vendorbill/vendors').get(catchErrors(vendorBillController.vendors));

// Preview next invoice number without creating
router
  .route('/invoice/nextNumber')
  .get(catchErrors(appControllers['invoiceController'].nextNumber));

module.exports = router;
