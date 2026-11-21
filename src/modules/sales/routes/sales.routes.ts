import { Router } from 'express';
import { SalesController } from '../controllers/sales.controller';
import { authenticateJWT } from '../../../core/tenant/tenant-context.middleware';
import { requirePermissions } from '../../../core/rbac/rbac.guard';
import { Permission } from '../../../core/rbac/permissions';

export function createSalesRoutes(): Router {
  const router = Router();
  const controller = new SalesController();

  router.use(authenticateJWT);

  // ---------------- Customers ---------------- //
  router.post(
    '/customers',
    requirePermissions(Permission.CUSTOMER_MANAGE),
    controller.createCustomer
  );
  router.get('/customers', requirePermissions(Permission.CUSTOMER_READ), controller.listCustomers);
  router.get('/customers/:id', requirePermissions(Permission.CUSTOMER_READ), controller.getCustomer);
  router.patch('/customers/:id', requirePermissions(Permission.CUSTOMER_MANAGE), controller.updateCustomer);
  router.delete('/customers/:id', requirePermissions(Permission.CUSTOMER_MANAGE), controller.deleteCustomer);

  // ---------------- Price Lists ---------------- //
  router.post(
    '/customers/:customerId/price-list',
    requirePermissions(Permission.CUSTOMER_MANAGE),
    controller.upsertPriceList
  );
  router.get(
    '/customers/:customerId/price-list',
    requirePermissions(Permission.CUSTOMER_READ),
    controller.listCustomerPriceList
  );
  router.post(
    '/price-lists',
    requirePermissions(Permission.CUSTOMER_MANAGE),
    controller.upsertPriceList
  );
  router.get(
    '/price-lists/best-price/:variantId',
    requirePermissions(Permission.CUSTOMER_READ),
    controller.findBestPrice
  );

  // ---------------- Quotations ---------------- //
  router.post(
    '/quotations',
    requirePermissions(Permission.SALES_ORDER_CREATE),
    controller.createQuotation
  );
  router.get('/quotations', requirePermissions(Permission.SALES_ORDER_READ), controller.listQuotations);
  router.get('/quotations/:id', requirePermissions(Permission.SALES_ORDER_READ), controller.getQuotation);
  router.patch(
    '/quotations/:id/status',
    requirePermissions(Permission.SALES_ORDER_CREATE),
    controller.updateQuotationStatus
  );

  // ---------------- Sales Orders ---------------- //
  router.post(
    '/sales-orders',
    requirePermissions(Permission.SALES_ORDER_CREATE),
    controller.createSalesOrder
  );
  router.get('/sales-orders', requirePermissions(Permission.SALES_ORDER_READ), controller.listSalesOrders);
  router.get('/sales-orders/:id', requirePermissions(Permission.SALES_ORDER_READ), controller.getSalesOrder);
  router.post(
    '/sales-orders/:id/confirm',
    requirePermissions(Permission.SALES_ORDER_APPROVE),
    controller.confirmSalesOrder
  );
  router.post(
    '/sales-orders/:id/cancel',
    requirePermissions(Permission.SALES_ORDER_APPROVE),
    controller.cancelSalesOrder
  );

  // ---------------- Shipments (Deliveries) ---------------- //
  router.post(
    '/sales-orders/:orderId/shipments',
    requirePermissions(Permission.STOCK_ISSUE),
    controller.createShipment
  );
  router.get('/shipments', requirePermissions(Permission.SALES_ORDER_READ), controller.listShipments);
  router.get('/shipments/:id', requirePermissions(Permission.SALES_ORDER_READ), controller.getShipment);

  // ---------------- Invoices & Payments ---------------- //
  router.post(
    '/sales-orders/:orderId/invoices',
    requirePermissions(Permission.SALES_ORDER_CREATE),
    controller.createSalesInvoice
  );
  router.get('/invoices', requirePermissions(Permission.SALES_ORDER_READ), controller.listSalesInvoices);
  router.get('/invoices/:id', requirePermissions(Permission.SALES_ORDER_READ), controller.getSalesInvoice);
  router.post(
    '/invoices/:id/payments',
    requirePermissions(Permission.SALES_ORDER_CREATE),
    controller.recordPayment
  );

  // ---------------- Returns & Credit Notes ---------------- //
  router.post(
    '/sales-orders/:orderId/returns',
    requirePermissions(Permission.STOCK_RECEIVE),
    controller.processSalesReturn
  );
  router.get('/returns', requirePermissions(Permission.SALES_ORDER_READ), controller.listSalesReturns);
  router.get('/returns/:id', requirePermissions(Permission.SALES_ORDER_READ), controller.getSalesReturn);

  return router;
}

export const salesRoutes = createSalesRoutes();
