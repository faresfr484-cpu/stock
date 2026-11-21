import { Router } from 'express';
import { PurchasingController } from '../controllers/purchasing.controller';
import { authenticateJWT } from '../../../core/tenant/tenant-context.middleware';
import { requirePermissions } from '../../../core/rbac/rbac.guard';
import { Permission } from '../../../core/rbac/permissions';

const router = Router();
const controller = new PurchasingController();

router.use(authenticateJWT);

// Auto-Suggest POs from Reorder Points
router.get('/auto-suggest', requirePermissions(Permission.PURCHASE_ORDER_READ), controller.autoSuggestPurchaseOrders);

// Suppliers
router.post('/suppliers', requirePermissions(Permission.SUPPLIER_MANAGE), controller.createSupplier);
router.get('/suppliers', requirePermissions(Permission.SUPPLIER_READ), controller.listSuppliers);
router.get('/suppliers/:id', requirePermissions(Permission.SUPPLIER_READ), controller.getSupplier);
router.patch('/suppliers/:id', requirePermissions(Permission.SUPPLIER_MANAGE), controller.updateSupplier);
router.delete('/suppliers/:id', requirePermissions(Permission.SUPPLIER_MANAGE), controller.deleteSupplier);

// Price Lists
router.post('/suppliers/:supplierId/price-list', requirePermissions(Permission.SUPPLIER_MANAGE), controller.upsertPriceList);
router.get('/suppliers/:supplierId/price-list', requirePermissions(Permission.SUPPLIER_READ), controller.listPriceListForSupplier);
router.get('/products/variants/:variantId/prices', requirePermissions(Permission.SUPPLIER_READ), controller.listPriceListForVariant);

// Purchase Requests
router.post('/purchase-requests', requirePermissions(Permission.PURCHASE_ORDER_CREATE), controller.createPurchaseRequest);
router.get('/purchase-requests', requirePermissions(Permission.PURCHASE_ORDER_READ), controller.listPurchaseRequests);
router.get('/purchase-requests/:id', requirePermissions(Permission.PURCHASE_ORDER_READ), controller.getPurchaseRequest);
router.post('/purchase-requests/:id/submit', requirePermissions(Permission.PURCHASE_ORDER_CREATE), controller.submitPurchaseRequest);
router.post('/purchase-requests/:id/approve', requirePermissions(Permission.PURCHASE_ORDER_APPROVE), controller.approvePurchaseRequest);
router.post('/purchase-requests/:id/reject', requirePermissions(Permission.PURCHASE_ORDER_APPROVE), controller.rejectPurchaseRequest);

// Purchase Orders
router.post('/purchase-orders', requirePermissions(Permission.PURCHASE_ORDER_CREATE), controller.createPurchaseOrder);
router.get('/purchase-orders', requirePermissions(Permission.PURCHASE_ORDER_READ), controller.listPurchaseOrders);
router.get('/purchase-orders/:id', requirePermissions(Permission.PURCHASE_ORDER_READ), controller.getPurchaseOrder);
router.post('/purchase-orders/:id/approve', requirePermissions(Permission.PURCHASE_ORDER_APPROVE), controller.approvePurchaseOrder);
router.post('/purchase-orders/:id/issue', requirePermissions(Permission.PURCHASE_ORDER_CREATE), controller.issuePurchaseOrder);
router.post('/purchase-orders/:id/cancel', requirePermissions(Permission.PURCHASE_ORDER_CREATE), controller.cancelPurchaseOrder);

// Goods Receipts
router.post('/purchase-orders/:poId/receive', requirePermissions(Permission.STOCK_RECEIVE), controller.receiveGoods);
router.get('/goods-receipts', requirePermissions(Permission.PURCHASE_ORDER_READ), controller.listGoodsReceipts);
router.get('/goods-receipts/:id', requirePermissions(Permission.PURCHASE_ORDER_READ), controller.getGoodsReceipt);

// Supplier Invoices & 3-Way Matching
router.post('/purchase-orders/:poId/invoices', requirePermissions(Permission.PURCHASE_ORDER_CREATE), controller.createSupplierInvoice);
router.get('/supplier-invoices', requirePermissions(Permission.PURCHASE_ORDER_READ), controller.listSupplierInvoices);
router.get('/supplier-invoices/:id', requirePermissions(Permission.PURCHASE_ORDER_READ), controller.getSupplierInvoice);

export const purchasingRoutes = router;

