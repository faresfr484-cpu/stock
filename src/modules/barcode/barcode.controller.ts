import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Types } from 'mongoose';
import { BarcodeService } from './barcode.service';
import { StockLedgerService } from '../inventory/services/stock-ledger.service';
import { ProductVariantModel } from '../products/models/product-variant.model';
import { getTenantId, getTenantContext } from '../../core/tenant/tenant-context';
import { BadRequestError, NotFoundError } from '../../core/errors/app-error';

const generateLabelsSchema = z.object({
  items: z.array(
    z.object({
      text: z.string().min(1),
      type: z.enum(['code128', 'ean13', 'qr']).optional(),
      label: z.string().optional(),
      subLabel: z.string().optional()
    })
  ).min(1, 'At least one item is required'),
  options: z.object({
    labelsPerRow: z.number().min(1).max(10).optional(),
    labelWidthMm: z.number().positive().optional(),
    labelHeightMm: z.number().positive().optional(),
    marginMm: z.number().min(0).optional()
  }).optional()
});

const scanReceiveSchema = z.object({
  code: z.string().min(1),
  warehouseId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  quantity: z.number().positive(),
  unitCost: z.number().min(0).optional(),
  batchId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  locationId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  serialNumbers: z.array(z.string()).optional(),
  notes: z.string().max(500).optional(),
  idempotencyKey: z.string().optional()
});

const scanIssueSchema = z.object({
  code: z.string().min(1),
  warehouseId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  quantity: z.number().positive(),
  batchId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  locationId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  serialNumbers: z.array(z.string()).optional(),
  notes: z.string().max(500).optional(),
  idempotencyKey: z.string().optional()
});

const scanTransferSchema = z.object({
  code: z.string().min(1),
  sourceWarehouseId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  targetWarehouseId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  quantity: z.number().positive(),
  batchId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  notes: z.string().max(500).optional(),
  idempotencyKey: z.string().optional()
});

const scanCountSchema = z.object({
  code: z.string().min(1),
  warehouseId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  countedQuantity: z.number().min(0),
  batchId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  locationId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  notes: z.string().max(500).optional(),
  idempotencyKey: z.string().optional()
});

const bulkScanSchema = z.object({
  scans: z.array(
    z.object({
      action: z.enum(['receive', 'issue', 'count']),
      code: z.string().min(1),
      warehouseId: z.string().regex(/^[0-9a-fA-F]{24}$/),
      quantity: z.number().min(0),
      unitCost: z.number().min(0).optional(),
      batchId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
      locationId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
      serialNumbers: z.array(z.string()).optional(),
      notes: z.string().optional(),
      idempotencyKey: z.string().optional()
    })
  ).min(1)
});

export class BarcodeController {
  private barcodeService = new BarcodeService();
  private stockLedgerService = new StockLedgerService();

  // ── Barcode & QR Generation ──────────────────────────────────────────

  getProductBarcode = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const format = req.query.format === 'svg' ? 'svg' : 'png';
      const variant = await ProductVariantModel.findById(new Types.ObjectId(req.params.variantId));
      if (!variant) {
        throw new NotFoundError(`Product variant '${req.params.variantId}' not found`);
      }

      const text = variant.sku || variant.barcode || '';
      const buffer = await this.barcodeService.generateCode128(text, format);

      res.setHeader('Content-Type', format === 'svg' ? 'image/svg+xml' : 'image/png');
      res.setHeader('Content-Disposition', `inline; filename="barcode-${variant.sku}.${format}"`);
      res.status(200).send(buffer);
    } catch (err) {
      next(err);
    }
  };

  getProductEan = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const format = req.query.format === 'svg' ? 'svg' : 'png';
      const variant = await ProductVariantModel.findById(new Types.ObjectId(req.params.variantId));
      if (!variant) {
        throw new NotFoundError(`Product variant '${req.params.variantId}' not found`);
      }

      const text = variant.barcode || variant.sku.replace(/\D/g, '').padEnd(12, '0');
      const buffer = await this.barcodeService.generateEAN13(text, format);

      res.setHeader('Content-Type', format === 'svg' ? 'image/svg+xml' : 'image/png');
      res.setHeader('Content-Disposition', `inline; filename="ean-${variant.sku}.${format}"`);
      res.status(200).send(buffer);
    } catch (err) {
      next(err);
    }
  };

  getQRCode = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { type, id } = req.params;
      const format = req.query.format === 'svg' ? 'svg' : 'png';

      const payload = JSON.stringify({ type, id, v: 1 });
      const buffer = await this.barcodeService.generateQR(payload, format);

      res.setHeader('Content-Type', format === 'svg' ? 'image/svg+xml' : 'image/png');
      res.setHeader('Content-Disposition', `inline; filename="qr-${type}-${id}.${format}"`);
      res.status(200).send(buffer);
    } catch (err) {
      next(err);
    }
  };

  generateLabelSheet = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = generateLabelsSchema.parse(req.body);
      const pdfBuffer = await this.barcodeService.generateLabelSheetPDF(
        validated.items,
        validated.options
      );

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="labels.pdf"');
      res.status(200).send(pdfBuffer);
    } catch (err) {
      next(err);
    }
  };

  // ── Universal Scan Resolver ──────────────────────────────────────────

  resolveScan = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tenantId = getTenantId();
      const result = await this.barcodeService.resolveCode(req.params.code, tenantId);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  // ── Scan Actions ─────────────────────────────────────────────────────

  scanReceive = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = scanReceiveSchema.parse(req.body);
      const tenantId = getTenantId();
      const userId = getTenantContext()?.userId || 'SYSTEM';

      const resolved = await this.barcodeService.resolveCode(validated.code, tenantId);
      if (resolved.entityType !== 'product_variant') {
        throw new BadRequestError(`Scanned code must resolve to a product variant, got '${resolved.entityType}'`);
      }

      const variantId = resolved.entity._id.toString();
      const movement = await this.stockLedgerService.receiveStock(
        {
          variantId,
          warehouseId: validated.warehouseId,
          locationId: validated.locationId,
          batchId: validated.batchId,
          serialNumbers: validated.serialNumbers,
          quantity: validated.quantity,
          unitCost: validated.unitCost ?? 0,
          referenceType: 'SCAN',
          referenceId: `SCAN-RCV-${validated.code}`,
          notes: validated.notes || `Scanned receipt of ${validated.code}`,
          idempotencyKey: validated.idempotencyKey
        },
        tenantId,
        userId
      );

      res.status(200).json({ success: true, data: movement });
    } catch (err) {
      next(err);
    }
  };

  scanIssue = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = scanIssueSchema.parse(req.body);
      const tenantId = getTenantId();
      const userId = getTenantContext()?.userId || 'SYSTEM';

      const resolved = await this.barcodeService.resolveCode(validated.code, tenantId);
      if (resolved.entityType !== 'product_variant') {
        throw new BadRequestError(`Scanned code must resolve to a product variant, got '${resolved.entityType}'`);
      }

      const variantId = resolved.entity._id.toString();
      const movement = await this.stockLedgerService.issueStock(
        {
          variantId,
          warehouseId: validated.warehouseId,
          locationId: validated.locationId,
          batchId: validated.batchId,
          serialNumbers: validated.serialNumbers,
          quantity: validated.quantity,
          referenceType: 'SCAN',
          referenceId: `SCAN-ISS-${validated.code}`,
          notes: validated.notes || `Scanned issue of ${validated.code}`,
          idempotencyKey: validated.idempotencyKey
        },
        tenantId,
        userId
      );

      res.status(200).json({ success: true, data: movement });
    } catch (err) {
      next(err);
    }
  };

  scanTransfer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = scanTransferSchema.parse(req.body);
      const tenantId = getTenantId();
      const userId = getTenantContext()?.userId || 'SYSTEM';

      const resolved = await this.barcodeService.resolveCode(validated.code, tenantId);
      if (resolved.entityType !== 'product_variant') {
        throw new BadRequestError(`Scanned code must resolve to a product variant, got '${resolved.entityType}'`);
      }

      const variantId = resolved.entity._id.toString();

      // Issue from source warehouse
      const outMovement = await this.stockLedgerService.issueStock(
        {
          variantId,
          warehouseId: validated.sourceWarehouseId,
          batchId: validated.batchId,
          quantity: validated.quantity,
          referenceType: 'SCAN',
          referenceId: `SCAN-XFER-${validated.code}`,
          notes: `Scan transfer out: ${validated.notes || ''}`,
          idempotencyKey: validated.idempotencyKey ? `${validated.idempotencyKey}-out` : undefined
        },
        tenantId,
        userId
      );

      // Receive into target warehouse
      const inMovement = await this.stockLedgerService.receiveStock(
        {
          variantId,
          warehouseId: validated.targetWarehouseId,
          batchId: validated.batchId,
          quantity: validated.quantity,
          unitCost: Math.abs(outMovement.unitCost || 0),
          referenceType: 'SCAN',
          referenceId: `SCAN-XFER-${validated.code}`,
          notes: `Scan transfer in: ${validated.notes || ''}`,
          idempotencyKey: validated.idempotencyKey ? `${validated.idempotencyKey}-in` : undefined
        },
        tenantId,
        userId
      );

      res.status(200).json({
        success: true,
        data: {
          transferOut: outMovement,
          transferIn: inMovement
        }
      });
    } catch (err) {
      next(err);
    }
  };

  scanCount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = scanCountSchema.parse(req.body);
      const tenantId = getTenantId();
      const userId = getTenantContext()?.userId || 'SYSTEM';

      const resolved = await this.barcodeService.resolveCode(validated.code, tenantId);
      if (resolved.entityType !== 'product_variant') {
        throw new BadRequestError(`Scanned code must resolve to a product variant, got '${resolved.entityType}'`);
      }

      const variantId = resolved.entity._id.toString();
      const currentBalance = await this.stockLedgerService.getCurrentBalance(
        variantId,
        validated.warehouseId,
        validated.locationId,
        validated.batchId
      );

      const currentOnHand = currentBalance?.onHandQuantity ?? 0;
      const difference = validated.countedQuantity - currentOnHand;

      if (difference === 0) {
        res.status(200).json({
          success: true,
          data: {
            message: 'Stock count verified. No variance detected.',
            counted: validated.countedQuantity,
            systemOnHand: currentOnHand,
            variance: 0
          }
        });
        return;
      }

      const movement = await this.stockLedgerService.adjustStock(
        {
          variantId,
          warehouseId: validated.warehouseId,
          locationId: validated.locationId,
          batchId: validated.batchId,
          adjustedQuantity: difference,
          reason: `Stocktake count: counted ${validated.countedQuantity}, system had ${currentOnHand}. Variance: ${difference}`,
          idempotencyKey: validated.idempotencyKey
        },
        tenantId,
        userId
      );

      res.status(200).json({
        success: true,
        data: {
          movement,
          variance: difference,
          previousOnHand: currentOnHand,
          newOnHand: validated.countedQuantity
        }
      });
    } catch (err) {
      next(err);
    }
  };

  scanBulk = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = bulkScanSchema.parse(req.body);
      const tenantId = getTenantId();
      const userId = getTenantContext()?.userId || 'SYSTEM';

      const results: any[] = [];

      for (let i = 0; i < validated.scans.length; i++) {
        const item = validated.scans[i];
        try {
          const resolved = await this.barcodeService.resolveCode(item.code, tenantId);
          if (resolved.entityType !== 'product_variant') {
            throw new BadRequestError(`Code '${item.code}' does not resolve to product variant`);
          }

          const variantId = resolved.entity._id.toString();
          let movement;

          if (item.action === 'receive') {
            movement = await this.stockLedgerService.receiveStock(
              {
                variantId,
                warehouseId: item.warehouseId,
                locationId: item.locationId,
                batchId: item.batchId,
                serialNumbers: item.serialNumbers,
                quantity: item.quantity,
                unitCost: item.unitCost ?? 0,
                referenceType: 'SCAN',
                referenceId: `BULK-RCV-${item.code}`,
                notes: item.notes,
                idempotencyKey: item.idempotencyKey
              },
              tenantId,
              userId
            );
          } else if (item.action === 'issue') {
            movement = await this.stockLedgerService.issueStock(
              {
                variantId,
                warehouseId: item.warehouseId,
                locationId: item.locationId,
                batchId: item.batchId,
                serialNumbers: item.serialNumbers,
                quantity: item.quantity,
                referenceType: 'SCAN',
                referenceId: `BULK-ISS-${item.code}`,
                notes: item.notes,
                idempotencyKey: item.idempotencyKey
              },
              tenantId,
              userId
            );
          } else if (item.action === 'count') {
            const currentBalance = await this.stockLedgerService.getCurrentBalance(
              variantId,
              item.warehouseId,
              item.locationId,
              item.batchId
            );
            const currentOnHand = currentBalance?.onHandQuantity ?? 0;
            const difference = item.quantity - currentOnHand;

            if (difference !== 0) {
              movement = await this.stockLedgerService.adjustStock(
                {
                  variantId,
                  warehouseId: item.warehouseId,
                  locationId: item.locationId,
                  batchId: item.batchId,
                  adjustedQuantity: difference,
                  reason: `Bulk stock count: variance ${difference}`,
                  idempotencyKey: item.idempotencyKey
                },
                tenantId,
                userId
              );
            }
          }

          results.push({
            index: i,
            idempotencyKey: item.idempotencyKey,
            success: true,
            data: movement
          });
        } catch (error: any) {
          results.push({
            index: i,
            idempotencyKey: item.idempotencyKey,
            success: false,
            error: error.message || 'Operation failed'
          });
        }
      }

      const totalSuccess = results.filter(r => r.success).length;
      res.status(200).json({
        success: true,
        summary: {
          total: validated.scans.length,
          successful: totalSuccess,
          failed: validated.scans.length - totalSuccess
        },
        data: results
      });
    } catch (err) {
      next(err);
    }
  };
}
