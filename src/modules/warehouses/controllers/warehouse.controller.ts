import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { WarehouseService } from '../services/warehouse.service';
import { getTenantId, getTenantContext } from '../../../core/tenant/tenant-context';

const createWarehouseSchema = z.object({
  name: z.string().min(2).max(100),
  code: z.string().min(2).max(20),
  address: z.string().max(250).optional(),
  departmentId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional().nullable(),
  capacitySqFt: z.number().min(0).optional(),
  managerUserId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional().nullable(),
  isActive: z.boolean().optional()
});

const updateWarehouseSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  address: z.string().max(250).optional(),
  departmentId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional().nullable(),
  capacitySqFt: z.number().min(0).optional(),
  managerUserId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional().nullable(),
  isActive: z.boolean().optional()
});

const createLocationSchema = z.object({
  code: z.string().min(1).max(30),
  zone: z.string().max(50).optional(),
  aisle: z.string().max(50).optional(),
  rack: z.string().max(50).optional(),
  bin: z.string().max(50).optional(),
  type: z.enum(['standard', 'receiving', 'dispatch', 'quarantine', 'scrap']).optional(),
  maxVolume: z.number().min(0).optional(),
  maxWeight: z.number().min(0).optional(),
  isActive: z.boolean().optional()
});

const updateLocationSchema = z.object({
  zone: z.string().max(50).optional(),
  aisle: z.string().max(50).optional(),
  rack: z.string().max(50).optional(),
  bin: z.string().max(50).optional(),
  type: z.enum(['standard', 'receiving', 'dispatch', 'quarantine', 'scrap']).optional(),
  maxVolume: z.number().min(0).optional(),
  maxWeight: z.number().min(0).optional(),
  isActive: z.boolean().optional()
});

const createTransferSchema = z.object({
  sourceWarehouseId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  targetWarehouseId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  notes: z.string().max(500).optional(),
  items: z.array(
    z.object({
      productVariantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
      requestedQty: z.number().positive(),
      sourceLocationId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
      targetLocationId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
      batchId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
      serialNumbers: z.array(z.string()).optional()
    })
  ).min(1, 'Transfer must include at least one item')
});

const receiveTransferSchema = z.object({
  items: z.array(
    z.object({
      variantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
      receivedQty: z.number().min(0),
      targetLocationId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional()
    })
  ).min(1)
});

export class WarehouseController {
  private warehouseService = new WarehouseService();

  // ── Warehouse Handlers ──────────────────────────────────────────────

  createWarehouse = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = createWarehouseSchema.parse(req.body);
      const tenantId = getTenantId();
      const userId = getTenantContext()?.userId || 'SYSTEM';

      const warehouse = await this.warehouseService.createWarehouse(validated, tenantId, userId);
      res.status(201).json({ success: true, data: warehouse });
    } catch (err) {
      next(err);
    }
  };

  listWarehouses = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const search = req.query.search as string;
      const isActive = req.query.isActive !== undefined ? req.query.isActive === 'true' : undefined;
      const departmentId = req.query.departmentId as string;

      const result = await this.warehouseService.listWarehouses(
        { search, isActive, departmentId },
        page,
        limit
      );

      res.status(200).json({
        success: true,
        data: result.warehouses,
        pagination: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages
        }
      });
    } catch (err) {
      next(err);
    }
  };

  getWarehouse = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const warehouse = await this.warehouseService.getWarehouse(req.params.id);
      res.status(200).json({ success: true, data: warehouse });
    } catch (err) {
      next(err);
    }
  };

  updateWarehouse = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = updateWarehouseSchema.parse(req.body);
      const userId = getTenantContext()?.userId || 'SYSTEM';
      const updated = await this.warehouseService.updateWarehouse(req.params.id, validated, userId);
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  deleteWarehouse = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = getTenantContext()?.userId || 'SYSTEM';
      const deleted = await this.warehouseService.softDeleteWarehouse(req.params.id, userId);
      res.status(200).json({ success: true, data: deleted });
    } catch (err) {
      next(err);
    }
  };

  // ── Location Handlers ───────────────────────────────────────────────

  createLocation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const warehouseId = req.params.warehouseId;
      const validated = createLocationSchema.parse(req.body);
      const userId = getTenantContext()?.userId || 'SYSTEM';

      const location = await this.warehouseService.createLocation(warehouseId, validated, userId);
      res.status(201).json({ success: true, data: location });
    } catch (err) {
      next(err);
    }
  };

  listLocations = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const warehouseId = req.params.warehouseId;
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 50;
      const type = req.query.type as any;
      const isActive = req.query.isActive !== undefined ? req.query.isActive === 'true' : undefined;

      const result = await this.warehouseService.listLocations(
        warehouseId,
        { type, isActive },
        page,
        limit
      );

      res.status(200).json({
        success: true,
        data: result.locations,
        pagination: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages
        }
      });
    } catch (err) {
      next(err);
    }
  };

  getLocation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const location = await this.warehouseService.getLocation(req.params.id);
      res.status(200).json({ success: true, data: location });
    } catch (err) {
      next(err);
    }
  };

  updateLocation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = updateLocationSchema.parse(req.body);
      const userId = getTenantContext()?.userId || 'SYSTEM';
      const updated = await this.warehouseService.updateLocation(req.params.id, validated, userId);
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  deleteLocation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = getTenantContext()?.userId || 'SYSTEM';
      const deleted = await this.warehouseService.softDeleteLocation(req.params.id, userId);
      res.status(200).json({ success: true, data: deleted });
    } catch (err) {
      next(err);
    }
  };

  // ── Transfer Handlers ───────────────────────────────────────────────

  createTransfer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = createTransferSchema.parse(req.body);
      const tenantId = getTenantId();
      const userId = getTenantContext()?.userId || 'SYSTEM';

      const transfer = await this.warehouseService.createTransfer(validated, tenantId, userId);
      res.status(201).json({ success: true, data: transfer });
    } catch (err) {
      next(err);
    }
  };

  listTransfers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const status = req.query.status as any;
      const sourceWarehouseId = req.query.sourceWarehouseId as string;
      const targetWarehouseId = req.query.targetWarehouseId as string;

      const result = await this.warehouseService.listTransfers(
        { status, sourceWarehouseId, targetWarehouseId },
        page,
        limit
      );

      res.status(200).json({
        success: true,
        data: result.transfers,
        pagination: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages
        }
      });
    } catch (err) {
      next(err);
    }
  };

  getTransfer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const transfer = await this.warehouseService.getTransfer(req.params.id);
      res.status(200).json({ success: true, data: transfer });
    } catch (err) {
      next(err);
    }
  };

  dispatchTransfer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = getTenantContext()?.userId || 'SYSTEM';
      const transfer = await this.warehouseService.dispatchTransfer(req.params.id, userId);
      res.status(200).json({ success: true, data: transfer });
    } catch (err) {
      next(err);
    }
  };

  receiveTransfer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = receiveTransferSchema.parse(req.body);
      const userId = getTenantContext()?.userId || 'SYSTEM';
      const transfer = await this.warehouseService.receiveTransfer(
        req.params.id,
        validated.items,
        userId
      );
      res.status(200).json({ success: true, data: transfer });
    } catch (err) {
      next(err);
    }
  };

  cancelTransfer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = getTenantContext()?.userId || 'SYSTEM';
      const transfer = await this.warehouseService.cancelTransfer(req.params.id, userId);
      res.status(200).json({ success: true, data: transfer });
    } catch (err) {
      next(err);
    }
  };
}

