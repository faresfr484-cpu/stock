import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { TenantService } from '../services/tenant.service';

const updateTenantSchema = z.object({
  name: z.string().min(2).optional(),
  settings: z.object({
    currency: z.string().length(3).optional(),
    taxRate: z.number().min(0).max(100).optional(),
    valuationMethod: z.enum(['FIFO', 'WEIGHTED_AVERAGE']).optional(),
    fiscalYearStart: z.string().optional(),
    timezone: z.string().optional(),
    language: z.enum(['en', 'ar']).optional()
  }).optional(),
  featureFlags: z.object({
    enableHr: z.boolean().optional(),
    enableMaintenance: z.boolean().optional(),
    enableAccounting: z.boolean().optional(),
    enableManufacturing: z.boolean().optional(),
    enableQuality: z.boolean().optional()
  }).optional()
});

const updateStatusSchema = z.object({
  status: z.enum(['active', 'suspended', 'trial'])
});

const updatePlanSchema = z.object({
  plan: z.enum(['basic', 'pro', 'enterprise'])
});

export class TenantController {
  constructor(private tenantService: TenantService = new TenantService()) {}

  getCurrentTenant = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tenantId = req.user!.tenantId;
      const tenant = await this.tenantService.getTenantById(tenantId);
      res.status(200).json({ success: true, data: tenant });
    } catch (error) {
      next(error);
    }
  };

  updateCurrentTenant = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tenantId = req.user!.tenantId;
      const validatedData = updateTenantSchema.parse(req.body);
      const updated = await this.tenantService.updateTenant(tenantId, validatedData);
      res.status(200).json({ success: true, data: updated });
    } catch (error) {
      next(error);
    }
  };

  // SuperAdmin endpoints
  listTenants = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const status = req.query.status as string | undefined;

      const result = await this.tenantService.listTenants(page, limit, status);
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  };

  getTenantById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const tenant = await this.tenantService.getTenantById(id);
      res.status(200).json({ success: true, data: tenant });
    } catch (error) {
      next(error);
    }
  };

  updateStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const { status } = updateStatusSchema.parse(req.body);
      const updated = await this.tenantService.updateStatus(id, status);
      res.status(200).json({ success: true, data: updated });
    } catch (error) {
      next(error);
    }
  };

  updatePlan = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const { plan } = updatePlanSchema.parse(req.body);
      const updated = await this.tenantService.updatePlan(id, plan);
      res.status(200).json({ success: true, data: updated });
    } catch (error) {
      next(error);
    }
  };
}

