import { Router } from 'express';
import { WarehouseController } from '../controllers/warehouse.controller';
import { authenticateJWT } from '../../../core/tenant/tenant-context.middleware';
import { requirePermissions } from '../../../core/rbac/rbac.guard';
import { Permission } from '../../../core/rbac/permissions';
import { checkPlanLimit } from '../../../core/tenant/tenant-subscription.guard';

const router = Router();
const controller = new WarehouseController();

router.use(authenticateJWT);

// Transfers
router.post('/transfers', requirePermissions(Permission.STOCK_TRANSFER), controller.createTransfer);
router.get('/transfers', requirePermissions(Permission.STOCK_READ), controller.listTransfers);
router.get('/transfers/:id', requirePermissions(Permission.STOCK_READ), controller.getTransfer);
router.post('/transfers/:id/dispatch', requirePermissions(Permission.STOCK_TRANSFER), controller.dispatchTransfer);
router.post('/transfers/:id/receive', requirePermissions(Permission.STOCK_TRANSFER), controller.receiveTransfer);
router.post('/transfers/:id/cancel', requirePermissions(Permission.STOCK_TRANSFER), controller.cancelTransfer);

// Locations (direct access by location id)
router.get('/locations/:id', requirePermissions(Permission.WAREHOUSE_READ), controller.getLocation);
router.patch('/locations/:id', requirePermissions(Permission.WAREHOUSE_MANAGE), controller.updateLocation);
router.delete('/locations/:id', requirePermissions(Permission.WAREHOUSE_MANAGE), controller.deleteLocation);

// Warehouses & Nested Locations
router.post('/:warehouseId/locations', requirePermissions(Permission.WAREHOUSE_MANAGE), controller.createLocation);
router.get('/:warehouseId/locations', requirePermissions(Permission.WAREHOUSE_READ), controller.listLocations);

router.post('/', requirePermissions(Permission.WAREHOUSE_MANAGE), checkPlanLimit('warehouses'), controller.createWarehouse);
router.get('/', requirePermissions(Permission.WAREHOUSE_READ), controller.listWarehouses);
router.get('/:id', requirePermissions(Permission.WAREHOUSE_READ), controller.getWarehouse);
router.patch('/:id', requirePermissions(Permission.WAREHOUSE_MANAGE), controller.updateWarehouse);
router.delete('/:id', requirePermissions(Permission.WAREHOUSE_MANAGE), controller.deleteWarehouse);

export const warehouseRoutes = router;

