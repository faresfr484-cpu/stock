import { Router } from 'express';
import { InventoryController } from '../controllers/inventory.controller';
import { authenticateJWT } from '../../../core/tenant/tenant-context.middleware';
import { requirePermissions } from '../../../core/rbac/rbac.guard';
import { Permission } from '../../../core/rbac/permissions';

const router = Router();
const controller = new InventoryController();

router.use(authenticateJWT);

// Movements
router.post('/movements', requirePermissions(Permission.STOCK_ADJUST), controller.createMovement);
router.get('/movements', requirePermissions(Permission.STOCK_READ), controller.listMovements);

// Balances & Stock Card
router.get('/balances', requirePermissions(Permission.STOCK_READ), controller.listBalances);
router.get('/balances/:variantId', requirePermissions(Permission.STOCK_READ), controller.getBalanceByVariant);
router.get('/stock-card/:variantId', requirePermissions(Permission.STOCK_READ), controller.getStockCard);

// Monitoring & Alerts
router.get('/low-stock', requirePermissions(Permission.STOCK_READ), controller.getLowStock);
router.get('/near-expiry', requirePermissions(Permission.STOCK_READ), controller.getNearExpiry);

// Batches
router.post('/batches', requirePermissions(Permission.STOCK_ADJUST), controller.createBatch);
router.get('/batches', requirePermissions(Permission.STOCK_READ), controller.listBatches);
router.get('/batches/:id', requirePermissions(Permission.STOCK_READ), controller.getBatch);
router.patch('/batches/:id/quarantine', requirePermissions(Permission.STOCK_ADJUST), controller.quarantineBatch);

// Serials
router.get('/serials', requirePermissions(Permission.STOCK_READ), controller.listSerials);
router.get('/serials/:serialNumber', requirePermissions(Permission.STOCK_READ), controller.getSerial);

// Reservations & Reconciliation
router.post('/reserve', requirePermissions(Permission.STOCK_ADJUST), controller.reserveStock);
router.post('/release', requirePermissions(Permission.STOCK_ADJUST), controller.releaseStock);
router.post('/reconcile', requirePermissions(Permission.STOCK_ADJUST), controller.reconcileBalances);

export const inventoryRoutes = router;

