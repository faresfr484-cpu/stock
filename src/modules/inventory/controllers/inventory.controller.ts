import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Types } from 'mongoose';
import { StockLedgerService } from '../services/stock-ledger.service';
import { StockMovementRepository } from '../repositories/stock-movement.repository';
import { BatchRepository } from '../repositories/batch.repository';
import { SerialNumberRepository } from '../repositories/serial-number.repository';
import { BatchModel } from '../models/batch.model';
import { ProductVariantModel } from '../../products/models/product-variant.model';
import { ProductModel } from '../../products/models/product.model';
import { StockBalanceModel } from '../models/stock-balance.model';
import { getTenantId, getTenantContext } from '../../../core/tenant/tenant-context';
import { BadRequestError, NotFoundError } from '../../../core/errors/app-error';

const createMovementSchema = z.object({
  type: z.enum([
    'RECEIPT',
    'ISSUE',
    'ADJUSTMENT_INCREASE',
    'ADJUSTMENT_DECREASE'
  ]),
  variantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  warehouseId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  locationId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional().nullable(),
  batchId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional().nullable(),
  serialNumbers: z.array(z.string()).optional(),
  quantity: z.number().positive('Quantity must be greater than 0'),
  unitCost: z.number().min(0).optional(),
  referenceType: z.enum(['PO', 'SO', 'WO', 'TRANSFER', 'ADJUSTMENT', 'QC', 'SCAN', 'MANUAL']).optional(),
  referenceId: z.string().optional(),
  notes: z.string().max(500).optional(),
  reason: z.string().max(500).optional(),
  idempotencyKey: z.string().optional()
});

const createBatchSchema = z.object({
  batchNumber: z.string().min(1).max(50),
  productVariantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  mfgDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)).optional(),
  expiryDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)).optional(),
  supplierId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional().nullable(),
  supplierBatchNumber: z.string().max(50).optional(),
  notes: z.string().max(500).optional()
});

const quarantineBatchSchema = z.object({
  reason: z.string().min(2).max(250)
});

const reserveStockSchema = z.object({
  variantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  warehouseId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  quantity: z.number().positive()
});

export class InventoryController {
  private stockLedgerService = new StockLedgerService();
  private movementRepo = new StockMovementRepository();
  private batchRepo = new BatchRepository();
  private serialRepo = new SerialNumberRepository();

  // ── Movements ─────────────────────────────────────────────────────────

  createMovement = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = createMovementSchema.parse(req.body);
      const tenantId = getTenantId();
      const userId = getTenantContext()?.userId || 'SYSTEM';

      let movement;
      if (validated.type === 'RECEIPT') {
        movement = await this.stockLedgerService.receiveStock(
          {
            variantId: validated.variantId,
            warehouseId: validated.warehouseId,
            locationId: validated.locationId ?? undefined,
            batchId: validated.batchId ?? undefined,
            serialNumbers: validated.serialNumbers,
            quantity: validated.quantity,
            unitCost: validated.unitCost ?? 0,
            referenceType: validated.referenceType ?? 'MANUAL',
            referenceId: validated.referenceId,
            notes: validated.notes,
            idempotencyKey: validated.idempotencyKey
          },
          tenantId,
          userId
        );
      } else if (validated.type === 'ISSUE') {
        movement = await this.stockLedgerService.issueStock(
          {
            variantId: validated.variantId,
            warehouseId: validated.warehouseId,
            locationId: validated.locationId ?? undefined,
            batchId: validated.batchId ?? undefined,
            serialNumbers: validated.serialNumbers,
            quantity: validated.quantity,
            referenceType: validated.referenceType ?? 'MANUAL',
            referenceId: validated.referenceId,
            notes: validated.notes,
            idempotencyKey: validated.idempotencyKey
          },
          tenantId,
          userId
        );
      } else if (validated.type === 'ADJUSTMENT_INCREASE' || validated.type === 'ADJUSTMENT_DECREASE') {
        const adjustedQuantity =
          validated.type === 'ADJUSTMENT_INCREASE'
            ? validated.quantity
            : -validated.quantity;

        movement = await this.stockLedgerService.adjustStock(
          {
            variantId: validated.variantId,
            warehouseId: validated.warehouseId,
            locationId: validated.locationId ?? undefined,
            batchId: validated.batchId ?? undefined,
            adjustedQuantity,
            unitCost: validated.unitCost,
            reason: validated.reason || validated.notes || 'Manual adjustment',
            idempotencyKey: validated.idempotencyKey
          },
          tenantId,
          userId
        );
      }

      res.status(201).json({ success: true, data: movement });
    } catch (err) {
      next(err);
    }
  };

  listMovements = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const variantId = req.query.variantId as string;
      const warehouseId = req.query.warehouseId as string;
      const type = req.query.type as string;
      const dateFrom = req.query.dateFrom ? new Date(req.query.dateFrom as string) : undefined;
      const dateTo = req.query.dateTo ? new Date(req.query.dateTo as string) : undefined;

      const result = await this.movementRepo.listMovements(
        { variantId, warehouseId, type, dateFrom, dateTo },
        page,
        limit
      );

      res.status(200).json({
        success: true,
        data: result.data,
        pagination: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: Math.ceil(result.total / limit)
        }
      });
    } catch (err) {
      next(err);
    }
  };

  // ── Balances & Stock Card ─────────────────────────────────────────────

  listBalances = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const warehouseId = req.query.warehouseId as string;
      const variantId = req.query.variantId as string;

      const result = await this.stockLedgerService.listBalances(
        { warehouseId, variantId },
        page,
        limit
      );

      res.status(200).json({
        success: true,
        data: result.data,
        pagination: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: Math.ceil(result.total / limit)
        }
      });
    } catch (err) {
      next(err);
    }
  };

  getBalanceByVariant = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const variantId = req.params.variantId;
      const warehouseId = req.query.warehouseId as string;
      const locationId = req.query.locationId as string;
      const batchId = req.query.batchId as string;

      if (warehouseId) {
        const balance = await this.stockLedgerService.getCurrentBalance(
          variantId,
          warehouseId,
          locationId,
          batchId
        );
        res.status(200).json({ success: true, data: balance });
      } else {
        const balances = await StockBalanceModel.find({
          productVariantId: new Types.ObjectId(variantId)
        });
        res.status(200).json({ success: true, data: balances });
      }
    } catch (err) {
      next(err);
    }
  };

  getStockCard = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const variantId = req.params.variantId;
      const warehouseId = req.query.warehouseId as string;
      const dateFrom = req.query.dateFrom ? new Date(req.query.dateFrom as string) : undefined;
      const dateTo = req.query.dateTo ? new Date(req.query.dateTo as string) : undefined;
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 50;

      const result = await this.stockLedgerService.getStockCard(
        variantId,
        warehouseId,
        dateFrom,
        dateTo,
        page,
        limit
      );

      res.status(200).json({
        success: true,
        data: result.data,
        pagination: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: Math.ceil(result.total / limit)
        }
      });
    } catch (err) {
      next(err);
    }
  };

  // ── Low Stock & Near Expiry ───────────────────────────────────────────

  getLowStock = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tenantId = getTenantId();
      const tenantObjId = new Types.ObjectId(tenantId);

      // Aggregate balances by productVariantId
      const balanceAgg = await StockBalanceModel.aggregate([
        { $match: { tenantId: tenantObjId } },
        {
          $group: {
            _id: '$productVariantId',
            totalAvailable: { $sum: '$availableQuantity' },
            totalOnHand: { $sum: '$onHandQuantity' }
          }
        }
      ]);

      const balanceMap = new Map<string, { available: number; onHand: number }>();
      for (const b of balanceAgg) {
        balanceMap.set(b._id.toString(), {
          available: b.totalAvailable,
          onHand: b.totalOnHand
        });
      }

      // Find variants
      const variants = await ProductVariantModel.find({
        tenantId: tenantObjId,
        isDeleted: false
      }).populate('productId');

      const lowStockItems: any[] = [];
      for (const v of variants) {
        const prod = v.productId as any;
        const reorderPoint = prod?.reorderPoint ?? 0;
        const minStock = prod?.minStock ?? 0;
        const threshold = reorderPoint > 0 ? reorderPoint : minStock;

        if (threshold > 0) {
          const current = balanceMap.get(v._id.toString()) || { available: 0, onHand: 0 };
          if (current.available <= threshold) {
            lowStockItems.push({
              variantId: v._id,
              sku: v.sku,
              name: v.name,
              productName: prod?.name,
              threshold,
              currentAvailable: current.available,
              currentOnHand: current.onHand
            });
          }
        }
      }

      res.status(200).json({ success: true, data: lowStockItems });
    } catch (err) {
      next(err);
    }
  };

  getNearExpiry = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const days = parseInt(req.query.days as string, 10) || 30;
      const targetDate = new Date();
      targetDate.setDate(targetDate.getDate() + days);

      const batches = await BatchModel.find({
        expiryDate: { $lte: targetDate, $gte: new Date(0) },
        isQuarantined: false
      }).sort({ expiryDate: 1 });

      res.status(200).json({ success: true, data: batches });
    } catch (err) {
      next(err);
    }
  };

  // ── Batches ───────────────────────────────────────────────────────────

  createBatch = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = createBatchSchema.parse(req.body);
      const tenantId = getTenantId();

      const existing = await this.batchRepo.findByBatchNumber(
        validated.productVariantId,
        validated.batchNumber
      );
      if (existing) {
        throw new BadRequestError(
          `Batch '${validated.batchNumber.toUpperCase()}' already exists for this product variant`
        );
      }

      const batch = await this.batchRepo.create({
        tenantId: new Types.ObjectId(tenantId),
        batchNumber: validated.batchNumber.toUpperCase().trim(),
        productVariantId: new Types.ObjectId(validated.productVariantId),
        mfgDate: validated.mfgDate ? new Date(validated.mfgDate) : undefined,
        expiryDate: validated.expiryDate ? new Date(validated.expiryDate) : undefined,
        supplierId: validated.supplierId ? new Types.ObjectId(validated.supplierId) : null,
        supplierBatchNumber: validated.supplierBatchNumber,
        notes: validated.notes,
        isQuarantined: false
      });

      res.status(201).json({ success: true, data: batch });
    } catch (err) {
      next(err);
    }
  };

  listBatches = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const variantId = req.query.variantId as string;
      const isQuarantined =
        req.query.isQuarantined !== undefined ? req.query.isQuarantined === 'true' : undefined;

      const fefo = req.query.fefo === 'true';
      if (fefo && variantId) {
        const batches = await this.batchRepo.findByProductFEFO(variantId);
        res.status(200).json({ success: true, data: batches });
        return;
      }

      const result = await this.batchRepo.list({ variantId, isQuarantined }, page, limit);

      res.status(200).json({
        success: true,
        data: result.data,
        pagination: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: Math.ceil(result.total / limit)
        }
      });
    } catch (err) {
      next(err);
    }
  };

  getBatch = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const batch = await this.batchRepo.findById(req.params.id);
      if (!batch) {
        throw new NotFoundError(`Batch '${req.params.id}' not found`);
      }
      res.status(200).json({ success: true, data: batch });
    } catch (err) {
      next(err);
    }
  };

  quarantineBatch = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = quarantineBatchSchema.parse(req.body);
      const updated = await this.batchRepo.quarantine(req.params.id, validated.reason);
      if (!updated) {
        throw new NotFoundError(`Batch '${req.params.id}' not found`);
      }
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  // ── Serials ───────────────────────────────────────────────────────────

  listSerials = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const variantId = req.query.variantId as string;
      const status = req.query.status as any;

      const result = await this.serialRepo.list({ variantId, status }, page, limit);

      res.status(200).json({
        success: true,
        data: result.data,
        pagination: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: Math.ceil(result.total / limit)
        }
      });
    } catch (err) {
      next(err);
    }
  };

  getSerial = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const serial = await this.serialRepo.findBySerialNumber(req.params.serialNumber);
      if (!serial) {
        throw new NotFoundError(`Serial number '${req.params.serialNumber}' not found`);
      }
      res.status(200).json({ success: true, data: serial });
    } catch (err) {
      next(err);
    }
  };

  // ── Reservations & Reconciliation ────────────────────────────────────

  reserveStock = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = reserveStockSchema.parse(req.body);
      const tenantId = getTenantId();

      await this.stockLedgerService.reserveStock(
        validated.variantId,
        validated.warehouseId,
        validated.quantity,
        tenantId
      );

      res.status(200).json({ success: true, message: 'Stock reserved successfully' });
    } catch (err) {
      next(err);
    }
  };

  releaseStock = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = reserveStockSchema.parse(req.body);
      const tenantId = getTenantId();

      await this.stockLedgerService.releaseReservation(
        validated.variantId,
        validated.warehouseId,
        validated.quantity,
        tenantId
      );

      res.status(200).json({ success: true, message: 'Stock reservation released successfully' });
    } catch (err) {
      next(err);
    }
  };

  reconcileBalances = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tenantId = getTenantId();
      const drifts = await this.stockLedgerService.reconcileBalances(tenantId);
      res.status(200).json({
        success: true,
        data: {
          reconciledAt: new Date(),
          totalDrifts: drifts.length,
          drifts
        }
      });
    } catch (err) {
      next(err);
    }
  };
}

