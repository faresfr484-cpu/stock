import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ManufacturingService } from '../services/manufacturing.service';

const createWorkCenterSchema = z.object({
  code: z.string().min(2).max(50),
  name: z.string().min(2).max(150),
  departmentId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  capacityPerHour: z.number().min(0.1),
  costPerHour: z.number().min(0),
  status: z.enum(['active', 'maintenance', 'inactive']).optional(),
  notes: z.string().max(500).optional()
});

const updateWorkCenterSchema = createWorkCenterSchema.partial();

const bomItemSchema = z.object({
  productVariantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  quantity: z.number().min(0.0001),
  scrapFactorPercent: z.number().min(0).max(100).optional(),
  unitCost: z.number().min(0).optional(),
  notes: z.string().max(255).optional()
});

const bomOperationSchema = z.object({
  workCenterId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  operationName: z.string().min(1).max(150),
  sequence: z.number().min(1),
  setupTimeMinutes: z.number().min(0).optional(),
  runTimeMinutesPerUnit: z.number().min(0)
});

const createBOMSchema = z.object({
  bomNumber: z.string().max(50).optional(),
  productVariantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  name: z.string().min(2).max(150),
  version: z.number().min(1).optional(),
  items: z.array(bomItemSchema).min(1),
  operations: z.array(bomOperationSchema).optional(),
  notes: z.string().max(1000).optional()
});

const createWorkOrderSchema = z.object({
  productVariantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  bomId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  warehouseId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  salesOrderId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  plannedQuantity: z.number().min(1),
  scheduledStartDate: z.string().datetime().or(z.date()),
  scheduledEndDate: z.string().datetime().or(z.date()),
  notes: z.string().max(1000).optional()
});

const completeWorkOrderSchema = z.object({
  actualProducedQuantity: z.number().min(1),
  scrapQuantity: z.number().min(0).optional(),
  notes: z.string().max(500).optional()
});

export class ManufacturingController {
  constructor(private mfgService = new ManufacturingService()) {}

  // ---------------- Work Centers ---------------- //

  createWorkCenter = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = createWorkCenterSchema.parse(req.body);
      const tenantId = req.user!.tenantId!;
      const userId = req.user!.userId;
      const wc = await this.mfgService.createWorkCenter(data, tenantId, userId);
      res.status(201).json({ success: true, data: wc });
    } catch (error) {
      next(error);
    }
  };

  getWorkCenter = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const wc = await this.mfgService.getWorkCenter(id);
      res.status(200).json({ success: true, data: wc });
    } catch (error) {
      next(error);
    }
  };

  listWorkCenters = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const departmentId = req.query.departmentId as string;
      const status = req.query.status as any;
      const search = req.query.search as string;

      const result = await this.mfgService.listWorkCenters({ departmentId, status, search }, page, limit);
      res.status(200).json({ success: true, data: result.workCenters, ...result });
    } catch (error) {
      next(error);
    }
  };

  updateWorkCenter = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const data = updateWorkCenterSchema.parse(req.body);
      const userId = req.user!.userId;
      const updated = await this.mfgService.updateWorkCenter(id, data, userId);
      res.status(200).json({ success: true, data: updated });
    } catch (error) {
      next(error);
    }
  };

  // ---------------- Bill of Materials (BOM) ---------------- //

  createBOM = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = createBOMSchema.parse(req.body);
      const tenantId = req.user!.tenantId!;
      const userId = req.user!.userId;
      const bom = await this.mfgService.createBOM(data, tenantId, userId);
      res.status(201).json({ success: true, data: bom });
    } catch (error) {
      next(error);
    }
  };

  getBOM = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const bom = await this.mfgService.getBOM(id);
      res.status(200).json({ success: true, data: bom });
    } catch (error) {
      next(error);
    }
  };

  listBOMs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const productVariantId = req.query.productVariantId as string;
      const isActive = req.query.isActive !== undefined ? req.query.isActive === 'true' : undefined;
      const search = req.query.search as string;

      const result = await this.mfgService.listBOMs({ productVariantId, isActive, search }, page, limit);
      res.status(200).json({ success: true, data: result.boms, ...result });
    } catch (error) {
      next(error);
    }
  };

  // ---------------- Work Orders ---------------- //

  createWorkOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = createWorkOrderSchema.parse(req.body);
      const tenantId = req.user!.tenantId!;
      const userId = req.user!.userId;
      const order = await this.mfgService.createWorkOrder(data, tenantId, userId);
      res.status(201).json({ success: true, data: order });
    } catch (error) {
      next(error);
    }
  };

  startWorkOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const userId = req.user!.userId;
      const order = await this.mfgService.startWorkOrder(id, userId);
      res.status(200).json({ success: true, data: order });
    } catch (error) {
      next(error);
    }
  };

  completeWorkOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const data = completeWorkOrderSchema.parse(req.body);
      const tenantId = req.user!.tenantId!;
      const userId = req.user!.userId;
      const order = await this.mfgService.completeWorkOrder(id, data, tenantId, userId);
      res.status(200).json({ success: true, data: order });
    } catch (error) {
      next(error);
    }
  };

  cancelWorkOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const userId = req.user!.userId;
      const order = await this.mfgService.cancelWorkOrder(id, userId);
      res.status(200).json({ success: true, data: order });
    } catch (error) {
      next(error);
    }
  };

  getWorkOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const order = await this.mfgService.getWorkOrder(id);
      res.status(200).json({ success: true, data: order });
    } catch (error) {
      next(error);
    }
  };

  listWorkOrders = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const productVariantId = req.query.productVariantId as string;
      const warehouseId = req.query.warehouseId as string;
      const status = req.query.status as any;
      const search = req.query.search as string;

      const result = await this.mfgService.listWorkOrders({ productVariantId, warehouseId, status, search }, page, limit);
      res.status(200).json({ success: true, data: result.orders, ...result });
    } catch (error) {
      next(error);
    }
  };

  // ---------------- MRP-Lite ---------------- //

  runMRPLite = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tenantId = req.user!.tenantId!;
      const userId = req.user!.userId;
      const result = await this.mfgService.runMRPLite(tenantId, userId);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  };
}

