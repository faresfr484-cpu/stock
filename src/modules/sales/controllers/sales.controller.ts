import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { SalesService } from '../services/sales.service';
import { QuotationStatus } from '../models/quotation.model';

const customerAddressSchema = z.object({
  street: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  postalCode: z.string().optional(),
  country: z.string().optional()
});

const createCustomerSchema = z.object({
  name: z.string().min(2).max(150),
  code: z.string().min(2).max(50),
  email: z.string().email().optional(),
  phone: z.string().max(30).optional(),
  contactPerson: z
    .object({
      name: z.string().min(1),
      email: z.string().email().optional(),
      phone: z.string().optional(),
      role: z.string().optional()
    })
    .optional(),
  billingAddress: customerAddressSchema.optional(),
  shippingAddress: customerAddressSchema.optional(),
  currency: z.string().length(3).optional(),
  paymentTerms: z.string().max(50).optional(),
  creditLimit: z.number().min(0).optional(),
  allowBackorder: z.boolean().optional(),
  priceTier: z.enum(['standard', 'wholesale', 'vip']).optional(),
  notes: z.string().max(1000).optional()
});

const updateCustomerSchema = createCustomerSchema.partial();

const upsertPriceListSchema = z.object({
  customerId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  priceTier: z.enum(['standard', 'wholesale', 'vip']).optional(),
  productVariantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  unitPrice: z.number().min(0),
  minOrderQty: z.number().min(1).optional(),
  discountPercent: z.number().min(0).max(100).optional(),
  currency: z.string().length(3).optional(),
  validFrom: z.string().datetime().or(z.date()).optional(),
  validTo: z.string().datetime().or(z.date()).optional(),
  notes: z.string().max(500).optional()
});

const quotationItemSchema = z.object({
  productVariantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  quantity: z.number().min(1),
  unitPrice: z.number().min(0),
  discountPercent: z.number().min(0).max(100).optional(),
  taxRate: z.number().min(0).optional(),
  notes: z.string().max(255).optional()
});

const createQuotationSchema = z.object({
  customerId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  items: z.array(quotationItemSchema).min(1),
  currency: z.string().length(3).optional(),
  exchangeRate: z.number().min(0).optional(),
  validUntil: z.string().datetime().or(z.date()),
  notes: z.string().max(1000).optional()
});

const salesOrderItemSchema = z.object({
  productVariantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  orderedQty: z.number().min(1),
  unitPrice: z.number().min(0),
  discountPercent: z.number().min(0).max(100).optional(),
  taxRate: z.number().min(0).optional(),
  notes: z.string().max(255).optional()
});

const createSalesOrderSchema = z.object({
  customerId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  warehouseId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  quotationId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  items: z.array(salesOrderItemSchema).min(1),
  currency: z.string().length(3).optional(),
  exchangeRate: z.number().min(0).optional(),
  paymentTerms: z.string().max(50).optional(),
  expectedShipmentDate: z.string().datetime().or(z.date()),
  isBackorderAllowed: z.boolean().optional(),
  notes: z.string().max(1000).optional()
});

const shipmentItemSchema = z.object({
  productVariantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  quantity: z.number().min(1),
  locationId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  batchId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  serialNumbers: z.array(z.string()).optional()
});

const createShipmentSchema = z.object({
  carrier: z.string().max(100).optional(),
  trackingNumber: z.string().max(100).optional(),
  items: z.array(shipmentItemSchema).min(1),
  notes: z.string().max(500).optional()
});

const salesInvoiceItemSchema = z.object({
  productVariantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  quantity: z.number().min(1),
  unitPrice: z.number().min(0),
  discountPercent: z.number().min(0).max(100).optional(),
  taxRate: z.number().min(0).optional()
});

const createSalesInvoiceSchema = z.object({
  shipmentId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  dueDate: z.string().datetime().or(z.date()),
  items: z.array(salesInvoiceItemSchema).min(1),
  notes: z.string().max(500).optional()
});

const recordPaymentSchema = z.object({
  amount: z.number().min(0.01)
});

const salesReturnItemSchema = z.object({
  productVariantId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  returnedQty: z.number().min(1),
  restock: z.boolean().optional(),
  condition: z.enum(['good', 'damaged', 'scrap']).optional(),
  reason: z.string().min(1).max(255),
  unitRefundAmount: z.number().min(0)
});

const processSalesReturnSchema = z.object({
  salesInvoiceId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  warehouseId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  items: z.array(salesReturnItemSchema).min(1),
  notes: z.string().max(500).optional()
});

export class SalesController {
  constructor(private salesService = new SalesService()) {}

  // ---------------- Customers ---------------- //

  createCustomer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = createCustomerSchema.parse(req.body);
      const tenantId = req.user!.tenantId!;
      const userId = req.user!.userId;
      const customer = await this.salesService.createCustomer(data, tenantId, userId);
      res.status(201).json({ success: true, data: customer });
    } catch (error) {
      next(error);
    }
  };

  updateCustomer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const data = updateCustomerSchema.parse(req.body);
      const userId = req.user!.userId;
      const customer = await this.salesService.updateCustomer(id, data, userId);
      res.status(200).json({ success: true, data: customer });
    } catch (error) {
      next(error);
    }
  };

  getCustomer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const customer = await this.salesService.getCustomer(id);
      res.status(200).json({ success: true, data: customer });
    } catch (error) {
      next(error);
    }
  };

  listCustomers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const search = req.query.search as string;
      const isActive = req.query.isActive !== undefined ? req.query.isActive === 'true' : undefined;
      const priceTier = req.query.priceTier as string;

      const result = await this.salesService.listCustomers({ search, isActive, priceTier }, page, limit);
      res.status(200).json({ success: true, data: result.customers, ...result });
    } catch (error) {
      next(error);
    }
  };

  deleteCustomer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const userId = req.user!.userId;
      const customer = await this.salesService.softDeleteCustomer(id, userId);
      res.status(200).json({ success: true, data: customer });
    } catch (error) {
      next(error);
    }
  };

  // ---------------- Price Lists ---------------- //

  upsertPriceList = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = upsertPriceListSchema.parse({
        ...req.body,
        customerId: req.params.customerId || req.body.customerId
      });
      const tenantId = req.user!.tenantId!;
      const userId = req.user!.userId;
      const priceList = await this.salesService.upsertPriceList(data, tenantId, userId);
      res.status(200).json({ success: true, data: priceList });
    } catch (error) {
      next(error);
    }
  };

  findBestPrice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { variantId } = req.params;
      const qty = req.query.qty ? parseInt(req.query.qty as string, 10) : 1;
      const customerId = req.query.customerId as string;
      const priceTier = req.query.priceTier as string;
      const result = await this.salesService.findBestPrice(variantId, qty, customerId, priceTier);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  };

  listCustomerPriceList = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { customerId } = req.params;
      const lists = await this.salesService.listPriceListForCustomer(customerId);
      res.status(200).json({ success: true, data: lists });
    } catch (error) {
      next(error);
    }
  };

  // ---------------- Quotations ---------------- //

  createQuotation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = createQuotationSchema.parse(req.body);
      const tenantId = req.user!.tenantId!;
      const userId = req.user!.userId;
      const quotation = await this.salesService.createQuotation(data, tenantId, userId);
      res.status(201).json({ success: true, data: quotation });
    } catch (error) {
      next(error);
    }
  };

  updateQuotationStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const { status } = req.body;
      const userId = req.user!.userId;
      const quotation = await this.salesService.updateQuotationStatus(id, status as QuotationStatus, userId);
      res.status(200).json({ success: true, data: quotation });
    } catch (error) {
      next(error);
    }
  };

  getQuotation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const quotation = await this.salesService.getQuotation(id);
      res.status(200).json({ success: true, data: quotation });
    } catch (error) {
      next(error);
    }
  };

  listQuotations = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const customerId = req.query.customerId as string;
      const status = req.query.status as QuotationStatus;
      const search = req.query.search as string;

      const result = await this.salesService.listQuotations({ customerId, status, search }, page, limit);
      res.status(200).json({ success: true, data: result.quotations, ...result });
    } catch (error) {
      next(error);
    }
  };

  // ---------------- Sales Orders ---------------- //

  createSalesOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = createSalesOrderSchema.parse(req.body);
      const tenantId = req.user!.tenantId!;
      const userId = req.user!.userId;
      const order = await this.salesService.createSalesOrder(data, tenantId, userId);
      res.status(201).json({ success: true, data: order });
    } catch (error) {
      next(error);
    }
  };

  confirmSalesOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const tenantId = req.user!.tenantId!;
      const userId = req.user!.userId;
      const order = await this.salesService.confirmSalesOrder(id, userId, tenantId);
      res.status(200).json({ success: true, data: order });
    } catch (error) {
      next(error);
    }
  };

  cancelSalesOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const tenantId = req.user!.tenantId!;
      const userId = req.user!.userId;
      const order = await this.salesService.cancelSalesOrder(id, userId, tenantId);
      res.status(200).json({ success: true, data: order });
    } catch (error) {
      next(error);
    }
  };

  getSalesOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const order = await this.salesService.getSalesOrder(id);
      res.status(200).json({ success: true, data: order });
    } catch (error) {
      next(error);
    }
  };

  listSalesOrders = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const customerId = req.query.customerId as string;
      const warehouseId = req.query.warehouseId as string;
      const status = req.query.status as any;
      const search = req.query.search as string;

      const result = await this.salesService.listSalesOrders({ customerId, warehouseId, status, search }, page, limit);
      res.status(200).json({ success: true, data: result.orders, ...result });
    } catch (error) {
      next(error);
    }
  };

  // ---------------- Shipments ---------------- //

  createShipment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { orderId } = req.params;
      const data = createShipmentSchema.parse(req.body);
      const tenantId = req.user!.tenantId!;
      const userId = req.user!.userId;
      const shipment = await this.salesService.createShipment(orderId, data, tenantId, userId);
      res.status(201).json({ success: true, data: shipment });
    } catch (error) {
      next(error);
    }
  };

  getShipment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const shipment = await this.salesService.getShipment(id);
      res.status(200).json({ success: true, data: shipment });
    } catch (error) {
      next(error);
    }
  };

  listShipments = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const salesOrderId = req.query.salesOrderId as string;
      const customerId = req.query.customerId as string;
      const status = req.query.status as any;
      const search = req.query.search as string;

      const result = await this.salesService.listShipments({ salesOrderId, customerId, status, search }, page, limit);
      res.status(200).json({ success: true, data: result.shipments, ...result });
    } catch (error) {
      next(error);
    }
  };

  // ---------------- Invoices & Payments ---------------- //

  createSalesInvoice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { orderId } = req.params;
      const data = createSalesInvoiceSchema.parse(req.body);
      const tenantId = req.user!.tenantId!;
      const userId = req.user!.userId;
      const invoice = await this.salesService.createSalesInvoice(orderId, data, tenantId, userId);
      res.status(201).json({ success: true, data: invoice });
    } catch (error) {
      next(error);
    }
  };

  recordPayment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const { amount } = recordPaymentSchema.parse(req.body);
      const userId = req.user!.userId;
      const invoice = await this.salesService.recordPayment(id, amount, userId);
      res.status(200).json({ success: true, data: invoice });
    } catch (error) {
      next(error);
    }
  };

  getSalesInvoice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const invoice = await this.salesService.getSalesInvoice(id);
      res.status(200).json({ success: true, data: invoice });
    } catch (error) {
      next(error);
    }
  };

  listSalesInvoices = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const salesOrderId = req.query.salesOrderId as string;
      const customerId = req.query.customerId as string;
      const status = req.query.status as any;
      const search = req.query.search as string;

      const result = await this.salesService.listSalesInvoices({ salesOrderId, customerId, status, search }, page, limit);
      res.status(200).json({ success: true, data: result.invoices, ...result });
    } catch (error) {
      next(error);
    }
  };

  // ---------------- Returns & Credit Notes ---------------- //

  processSalesReturn = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { orderId } = req.params;
      const data = processSalesReturnSchema.parse(req.body);
      const tenantId = req.user!.tenantId!;
      const userId = req.user!.userId;
      const salesReturn = await this.salesService.processSalesReturn(orderId, data, tenantId, userId);
      res.status(201).json({ success: true, data: salesReturn });
    } catch (error) {
      next(error);
    }
  };

  getSalesReturn = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const salesReturn = await this.salesService.getSalesReturn(id);
      res.status(200).json({ success: true, data: salesReturn });
    } catch (error) {
      next(error);
    }
  };

  listSalesReturns = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const salesOrderId = req.query.salesOrderId as string;
      const customerId = req.query.customerId as string;
      const status = req.query.status as any;
      const search = req.query.search as string;

      const result = await this.salesService.listSalesReturns({ salesOrderId, customerId, status, search }, page, limit);
      res.status(200).json({ success: true, data: result.returns, ...result });
    } catch (error) {
      next(error);
    }
  };
}

