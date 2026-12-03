import { Router } from 'express';
import { ManufacturingController } from '../controllers/manufacturing.controller';
import { authenticateJWT } from '../../../core/tenant/tenant-context.middleware';
import { requirePermissions } from '../../../core/rbac/rbac.guard';
import { Permission } from '../../../core/rbac/permissions';

export function createManufacturingRoutes(): Router {
  const router = Router();
  const controller = new ManufacturingController();

  router.use(authenticateJWT);

  // ---------------- Work Centers ---------------- //
  router.post(
    '/work-centers',
    requirePermissions(Permission.MANUFACTURING_MANAGE),
    controller.createWorkCenter
  );
  router.get(
    '/work-centers',
    requirePermissions(Permission.MANUFACTURING_READ),
    controller.listWorkCenters
  );
  router.get(
    '/work-centers/:id',
    requirePermissions(Permission.MANUFACTURING_READ),
    controller.getWorkCenter
  );
  router.patch(
    '/work-centers/:id',
    requirePermissions(Permission.MANUFACTURING_MANAGE),
    controller.updateWorkCenter
  );

  // ---------------- Bill of Materials (BOM) ---------------- //
  router.post(
    '/boms',
    requirePermissions(Permission.MANUFACTURING_MANAGE),
    controller.createBOM
  );
  router.get(
    '/boms',
    requirePermissions(Permission.MANUFACTURING_READ),
    controller.listBOMs
  );
  router.get(
    '/boms/:id',
    requirePermissions(Permission.MANUFACTURING_READ),
    controller.getBOM
  );

  // ---------------- Work Orders ---------------- //
  router.post(
    '/work-orders',
    requirePermissions(Permission.MANUFACTURING_MANAGE),
    controller.createWorkOrder
  );
  router.get(
    '/work-orders',
    requirePermissions(Permission.MANUFACTURING_READ),
    controller.listWorkOrders
  );
  router.get(
    '/work-orders/:id',
    requirePermissions(Permission.MANUFACTURING_READ),
    controller.getWorkOrder
  );
  router.post(
    '/work-orders/:id/start',
    requirePermissions(Permission.MANUFACTURING_MANAGE),
    controller.startWorkOrder
  );
  router.post(
    '/work-orders/:id/complete',
    requirePermissions(Permission.MANUFACTURING_MANAGE),
    controller.completeWorkOrder
  );
  router.post(
    '/work-orders/:id/cancel',
    requirePermissions(Permission.MANUFACTURING_MANAGE),
    controller.cancelWorkOrder
  );

  // ---------------- MRP-Lite ---------------- //
  router.post(
    '/mrp/run',
    requirePermissions(Permission.MANUFACTURING_READ),
    controller.runMRPLite
  );

  return router;
}

export const manufacturingRoutes = createManufacturingRoutes();

