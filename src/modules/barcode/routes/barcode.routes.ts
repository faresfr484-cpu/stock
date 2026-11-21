import { Router } from 'express';
import { BarcodeController } from '../barcode.controller';
import { authenticateJWT } from '../../../core/tenant/tenant-context.middleware';
import { requirePermissions } from '../../../core/rbac/rbac.guard';
import { Permission } from '../../../core/rbac/permissions';

const router = Router();
const controller = new BarcodeController();

router.use(authenticateJWT);

// Image & PDF generators
router.get('/barcode/product/:variantId', requirePermissions(Permission.STOCK_READ), controller.getProductBarcode);
router.get('/barcode/ean/:variantId', requirePermissions(Permission.STOCK_READ), controller.getProductEan);
router.get('/barcode/qr/:type/:id', requirePermissions(Permission.STOCK_READ), controller.getQRCode);
router.post('/barcode/labels', requirePermissions(Permission.STOCK_READ), controller.generateLabelSheet);

// Scan operations
router.get('/scan/:code', requirePermissions(Permission.STOCK_READ), controller.resolveScan);
router.post('/scan/receive', requirePermissions(Permission.STOCK_RECEIVE), controller.scanReceive);
router.post('/scan/issue', requirePermissions(Permission.STOCK_ISSUE), controller.scanIssue);
router.post('/scan/transfer', requirePermissions(Permission.STOCK_TRANSFER), controller.scanTransfer);
router.post('/scan/count', requirePermissions(Permission.STOCK_ADJUST), controller.scanCount);
router.post('/scan/bulk', requirePermissions(Permission.STOCK_ADJUST), controller.scanBulk);

export const barcodeRoutes = router;

