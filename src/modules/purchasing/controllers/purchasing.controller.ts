import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { PurchasingService } from '../services/purchasing.service';
import { getTenantId, getTenantContext } from '../../../core/tenant/tenant-context';

const createSupplierSchema = z.object({
  name: z.string().min(2).max(100),
  code: z.string().min(2).max(20),
  email: z.string().email(),
  phone: z.string().max(30).optional(),
  address: z.object({
    street: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    postalCode: z.string().optional(),
    country: z.string().optional()
  }).optional(),
  contactPerson: z.object({
    name: z.string().min(1),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    role: z.string().optional()
  }).optional(),
  taxId: z.string().max(50).optional(),
  currency: z.string().max(5).optional(),
  paymentTerms: z.string().max(50).optional(),
  leadTimeDays: z.number().min(0).optional(),
  rating: z.number().min(1).max(5).optional()
});

const createPriceListSchema = z.object({
  productVariantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  supplierProductCode: z.string().max(50).optional(),
  unitPrice: z.number().positive(),
  currency: z.string().max(5).optional(),
  minOrderQty: z.number().positive().optional(),
  leadTimeDays: z.number().min(0).optional(),
  validFrom: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)).optional(),
  validTo: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)).optional(),
  notes: z.string().max(500).optional()
});

const createPurchaseRequestSchema = z.object({
  departmentId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  requiredDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  notes: z.string().max(500).optional(),
  items: z.array(
    z.object({
      productVariantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
      requestedQty: z.number().positive(),
      estimatedUnitCost: z.number().min(0).optional(),
      notes: z.string().max(250).optional()
    })
  ).min(1, 'At least one item required')
});

const createPurchaseOrderSchema = z.object({
  supplierId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  warehouseId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  expectedDeliveryDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)),
  paymentTerms: z.string().max(50).optional(),
  currency: z.string().max(5).optional(),
  purchaseRequestId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  notes: z.string().max(500).optional(),
  items: z.array(
    z.object({
      productVariantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
      orderedQty: z.number().positive(),
      unitPrice: z.number().min(0),
      taxRate: z.number().min(0).optional()
    })
  ).min(1, 'At least one item required')
});

const receiveGoodsSchema = z.object({
  deliveryNoteNumber: z.string().max(100).optional(),
  notes: z.string().max(500).optional(),
  items: z.array(
    z.object({
      productVariantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
      locationId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
      batchNumber: z.string().max(50).optional(),
      expiryDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)).optional(),
      serialNumbers: z.array(z.string()).optional(),
      receivedQty: z.number().positive(),
      acceptedQty: z.number().min(0),
      rejectedQty: z.number().min(0).optional(),
      rejectionReason: z.string().max(250).optional(),
      unitCost: z.number().min(0).optional()
    })
  ).min(1, 'At least one item required')
});

const createSupplierInvoiceSchema = z.object({
  invoiceNumber: z.string().min(1).max(100),
  invoiceDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)),
  dueDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)),
  goodsReceiptId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  notes: z.string().max(500).optional(),
  items: z.array(
    z.object({
      productVariantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
      billedQty: z.number().positive(),
      unitPrice: z.number().min(0),
      taxRate: z.number().min(0).optional()
    })
  ).min(1, 'At least one item required')
});

export class PurchasingController {
  private service = new PurchasingService();

  // ── Suppliers ─────────────────────────────────────────────────────────────

  createSupplier = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = createSupplierSchema.parse(req.body);
      const tenantId = getTenantId();
      const userId = getTenantContext()?.userId || 'SYSTEM';

      const supplier = await this.service.createSupplier(validated, tenantId, userId);
      res.status(201).json({ success: true, data: supplier });
    } catch (err) {
      next(err);
    }
  };

  listSuppliers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const search = req.query.search as string;
      const isActive = req.query.isActive !== undefined ? req.query.isActive === 'true' : undefined;

      const result = await this.service.listSuppliers({ search, isActive }, page, limit);
      res.status(200).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  };

  getSupplier = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const supplier = await this.service.getSupplier(req.params.id);
      res.status(200).json({ success: true, data: supplier });
    } catch (err) {
      next(err);
    }
  };

  updateSupplier = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = createSupplierSchema.partial().parse(req.body);
      const userId = getTenantContext()?.userId || 'SYSTEM';
      const updated = await this.service.updateSupplier(req.params.id, validated, userId);
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  deleteSupplier = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = getTenantContext()?.userId || 'SYSTEM';
      const deleted = await this.service.softDeleteSupplier(req.params.id, userId);
      res.status(200).json({ success: true, data: deleted });
    } catch (err) {
      next(err);
    }
  };

  // ── Price Lists ───────────────────────────────────────────────────────────

  upsertPriceList = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const supplierId = req.params.supplierId;
      const validated = createPriceListSchema.parse(req.body);
      const tenantId = getTenantId();
      const userId = getTenantContext()?.userId || 'SYSTEM';

      const priceList = await this.service.upsertPriceList(
        { ...validated, supplierId },
        tenantId,
        userId
      );
      res.status(200).json({ success: true, data: priceList });
    } catch (err) {
      next(err);
    }
  };

  listPriceListForSupplier = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const list = await this.service.listPriceListForSupplier(req.params.supplierId);
      res.status(200).json({ success: true, data: list });
    } catch (err) {
      next(err);
    }
  };

  listPriceListForVariant = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const list = await this.service.listPriceListForVariant(req.params.variantId);
      res.status(200).json({ success: true, data: list });
    } catch (err) {
      next(err);
    }
  };

  // ── Purchase Requests ─────────────────────────────────────────────────────

  createPurchaseRequest = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = createPurchaseRequestSchema.parse(req.body);
      const tenantId = getTenantId();
      const userId = getTenantContext()?.userId || 'SYSTEM';

      const requestDoc = await this.service.createPurchaseRequest(validated, tenantId, userId);
      res.status(201).json({ success: true, data: requestDoc });
    } catch (err) {
      next(err);
    }
  };

  submitPurchaseRequest = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const updated = await this.service.submitPurchaseRequest(req.params.id);
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  approvePurchaseRequest = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = getTenantContext()?.userId || 'SYSTEM';
      const notes = req.body.notes;
      const updated = await this.service.approvePurchaseRequest(req.params.id, userId, notes);
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  rejectPurchaseRequest = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const reason = req.body.reason || 'Rejected by approver';
      const updated = await this.service.rejectPurchaseRequest(req.params.id, reason);
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  listPurchaseRequests = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const status = req.query.status as any;
      const departmentId = req.query.departmentId as string;

      const result = await this.service.listPurchaseRequests({ status, departmentId }, page, limit);
      res.status(200).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  };

  getPurchaseRequest = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const requestDoc = await this.service.getPurchaseRequest(req.params.id);
      res.status(200).json({ success: true, data: requestDoc });
    } catch (err) {
      next(err);
    }
  };

  // ── Purchase Orders ───────────────────────────────────────────────────────

  createPurchaseOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = createPurchaseOrderSchema.parse(req.body);
      const tenantId = getTenantId();
      const userId = getTenantContext()?.userId || 'SYSTEM';

      const po = await this.service.createPurchaseOrder(validated, tenantId, userId);
      res.status(201).json({ success: true, data: po });
    } catch (err) {
      next(err);
    }
  };

  approvePurchaseOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = getTenantContext()?.userId || 'SYSTEM';
      const po = await this.service.approvePurchaseOrder(req.params.id, userId);
      res.status(200).json({ success: true, data: po });
    } catch (err) {
      next(err);
    }
  };

  issuePurchaseOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = getTenantContext()?.userId || 'SYSTEM';
      const po = await this.service.issuePurchaseOrder(req.params.id, userId);
      res.status(200).json({ success: true, data: po });
    } catch (err) {
      next(err);
    }
  };

  cancelPurchaseOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = getTenantContext()?.userId || 'SYSTEM';
      const po = await this.service.cancelPurchaseOrder(req.params.id, userId);
      res.status(200).json({ success: true, data: po });
    } catch (err) {
      next(err);
    }
  };

  listPurchaseOrders = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const status = req.query.status as any;
      const supplierId = req.query.supplierId as string;
      const warehouseId = req.query.warehouseId as string;

      const result = await this.service.listPurchaseOrders({ status, supplierId, warehouseId }, page, limit);
      res.status(200).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  };

  getPurchaseOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const po = await this.service.getPurchaseOrder(req.params.id);
      res.status(200).json({ success: true, data: po });
    } catch (err) {
      next(err);
    }
  };

  // ── Goods Receipts ────────────────────────────────────────────────────────

  receiveGoods = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const poId = req.params.poId;
      const validated = receiveGoodsSchema.parse(req.body);
      const tenantId = getTenantId();
      const userId = getTenantContext()?.userId || 'SYSTEM';

      const receipt = await this.service.receiveGoods(poId, validated, tenantId, userId);
      res.status(201).json({ success: true, data: receipt });
    } catch (err) {
      next(err);
    }
  };

  listGoodsReceipts = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const supplierId = req.query.supplierId as string;
      const purchaseOrderId = req.query.purchaseOrderId as string;

      const result = await this.service.listGoodsReceipts({ supplierId, purchaseOrderId }, page, limit);
      res.status(200).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  };

  getGoodsReceipt = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const receipt = await this.service.getGoodsReceipt(req.params.id);
      res.status(200).json({ success: true, data: receipt });
    } catch (err) {
      next(err);
    }
  };

  // ── Supplier Invoices & 3-Way Matching ─────────────────────────────────────

  createSupplierInvoice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const poId = req.params.poId;
      const validated = createSupplierInvoiceSchema.parse(req.body);
      const tenantId = getTenantId();
      const userId = getTenantContext()?.userId || 'SYSTEM';

      const invoice = await this.service.createSupplierInvoice(poId, validated, tenantId, userId);
      res.status(201).json({ success: true, data: invoice });
    } catch (err) {
      next(err);
    }
  };

  listSupplierInvoices = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const matchStatus = req.query.matchStatus as any;
      const supplierId = req.query.supplierId as string;

      const result = await this.service.listSupplierInvoices({ matchStatus, supplierId }, page, limit);
      res.status(200).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  };

  getSupplierInvoice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const invoice = await this.service.getSupplierInvoice(req.params.id);
      res.status(200).json({ success: true, data: invoice });
    } catch (err) {
      next(err);
    }
  };

  // ── Auto-Suggest Purchase Orders ──────────────────────────────────────────

  autoSuggestPurchaseOrders = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tenantId = getTenantId();
      const suggestions = await this.service.autoSuggestPurchaseOrders(tenantId);
      res.status(200).json({ success: true, data: suggestions });
    } catch (err) {
      next(err);
    }
  };
}

