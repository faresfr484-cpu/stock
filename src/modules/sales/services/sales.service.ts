import { ClientSession, Types } from 'mongoose';
import { CustomerRepository, CustomerFilter } from '../repositories/customer.repository';
import { CustomerPriceListRepository } from '../repositories/customer-price-list.repository';
import { QuotationRepository, QuotationFilter } from '../repositories/quotation.repository';
import { SalesOrderRepository, SalesOrderFilter } from '../repositories/sales-order.repository';
import { ShipmentRepository, ShipmentFilter } from '../repositories/shipment.repository';
import { SalesInvoiceRepository, SalesInvoiceFilter } from '../repositories/sales-invoice.repository';
import { SalesReturnRepository, SalesReturnFilter } from '../repositories/sales-return.repository';
import { ICustomer } from '../models/customer.model';
import { ICustomerPriceList } from '../models/customer-price-list.model';
import { IQuotation, QuotationStatus } from '../models/quotation.model';
import { ISalesOrder, SalesOrderStatus } from '../models/sales-order.model';
import { IShipment } from '../models/shipment.model';
import { ISalesInvoice } from '../models/sales-invoice.model';
import { ISalesReturn } from '../models/sales-return.model';
import { StockLedgerService } from '../../inventory/services/stock-ledger.service';
import { StockBalanceRepository } from '../../inventory/repositories/stock-balance.repository';
import { ProductVariantModel } from '../../products/models/product-variant.model';
import { SequenceCounterModel } from '../../inventory/models/sequence-counter.model';
import { withTransaction } from '../../../core/database/transaction';
import { BadRequestError, NotFoundError, ConflictError } from '../../../core/errors/app-error';

export interface CreateCustomerDTO {
  name: string;
  code: string;
  email?: string;
  phone?: string;
  contactPerson?: {
    name: string;
    email?: string;
    phone?: string;
    role?: string;
  };
  billingAddress?: {
    street?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
  };
  shippingAddress?: {
    street?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
  };
  currency?: string;
  paymentTerms?: string;
  creditLimit?: number;
  allowBackorder?: boolean;
  priceTier?: 'standard' | 'wholesale' | 'vip';
  notes?: string;
}

export interface UpdateCustomerDTO {
  name?: string;
  email?: string;
  phone?: string;
  contactPerson?: {
    name?: string;
    email?: string;
    phone?: string;
    role?: string;
  };
  billingAddress?: {
    street?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
  };
  shippingAddress?: {
    street?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
  };
  currency?: string;
  paymentTerms?: string;
  creditLimit?: number;
  allowBackorder?: boolean;
  priceTier?: 'standard' | 'wholesale' | 'vip';
  notes?: string;
}

export interface CreateCustomerPriceListDTO {
  customerId?: string;
  priceTier?: 'standard' | 'wholesale' | 'vip';
  productVariantId: string;
  unitPrice: number;
  minOrderQty?: number;
  discountPercent?: number;
  currency?: string;
  validFrom?: Date | string;
  validTo?: Date | string;
  notes?: string;
}

export interface QuotationItemDTO {
  productVariantId: string;
  quantity: number;
  unitPrice: number;
  discountPercent?: number;
  taxRate?: number;
  notes?: string;
}

export interface CreateQuotationDTO {
  customerId: string;
  items: QuotationItemDTO[];
  currency?: string;
  exchangeRate?: number;
  validUntil: Date | string;
  notes?: string;
}

export interface SalesOrderItemDTO {
  productVariantId: string;
  orderedQty: number;
  unitPrice: number;
  discountPercent?: number;
  taxRate?: number;
  notes?: string;
}

export interface CreateSalesOrderDTO {
  customerId: string;
  warehouseId: string;
  quotationId?: string;
  items: SalesOrderItemDTO[];
  currency?: string;
  exchangeRate?: number;
  paymentTerms?: string;
  expectedShipmentDate: Date | string;
  isBackorderAllowed?: boolean;
  notes?: string;
}

export interface ShipmentItemDTO {
  productVariantId: string;
  quantity: number;
  locationId?: string;
  batchId?: string;
  serialNumbers?: string[];
}

export interface CreateShipmentDTO {
  carrier?: string;
  trackingNumber?: string;
  items: ShipmentItemDTO[];
  notes?: string;
}

export interface SalesInvoiceItemDTO {
  productVariantId: string;
  quantity: number;
  unitPrice: number;
  discountPercent?: number;
  taxRate?: number;
}

export interface CreateSalesInvoiceDTO {
  shipmentId?: string;
  dueDate: Date | string;
  items: SalesInvoiceItemDTO[];
  notes?: string;
}

export interface SalesReturnItemDTO {
  productVariantId: string;
  returnedQty: number;
  restock?: boolean;
  condition?: 'good' | 'damaged' | 'scrap';
  reason: string;
  unitRefundAmount: number;
}

export interface ProcessSalesReturnDTO {
  salesInvoiceId?: string;
  warehouseId: string;
  items: SalesReturnItemDTO[];
  notes?: string;
}

export class SalesService {
  constructor(
    private customerRepo = new CustomerRepository(),
    private priceListRepo = new CustomerPriceListRepository(),
    private quotationRepo = new QuotationRepository(),
    private orderRepo = new SalesOrderRepository(),
    private shipmentRepo = new ShipmentRepository(),
    private invoiceRepo = new SalesInvoiceRepository(),
    private returnRepo = new SalesReturnRepository(),
    private stockLedgerService = new StockLedgerService(),
    private stockBalanceRepo = new StockBalanceRepository()
  ) {}

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. CUSTOMERS
  // ─────────────────────────────────────────────────────────────────────────────

  async createCustomer(dto: CreateCustomerDTO, tenantId: string, userId: string): Promise<ICustomer> {
    const existing = await this.customerRepo.findByCode(dto.code);
    if (existing) {
      throw new ConflictError(`Customer with code '${dto.code}' already exists`);
    }

    const data: Partial<ICustomer> = {
      tenantId: new Types.ObjectId(tenantId),
      name: dto.name,
      code: dto.code.toUpperCase().trim(),
      email: dto.email,
      phone: dto.phone,
      contactPerson: dto.contactPerson,
      billingAddress: dto.billingAddress,
      shippingAddress: dto.shippingAddress,
      currency: dto.currency || 'USD',
      paymentTerms: dto.paymentTerms || 'Net 30',
      creditLimit: dto.creditLimit ?? 0,
      currentOutstandingBalance: 0,
      allowBackorder: dto.allowBackorder ?? false,
      priceTier: dto.priceTier || 'standard',
      notes: dto.notes,
      isActive: true,
      isDeleted: false,
      createdBy: new Types.ObjectId(userId),
      updatedBy: new Types.ObjectId(userId)
    };

    return this.customerRepo.create(data);
  }

  async updateCustomer(id: string, dto: UpdateCustomerDTO, userId: string): Promise<ICustomer> {
    await this.getCustomer(id);
    const updated = await this.customerRepo.update(id, {
      ...dto,
      updatedBy: new Types.ObjectId(userId)
    });
    return updated!;
  }

  async getCustomer(id: string): Promise<ICustomer> {
    const customer = await this.customerRepo.findById(id);
    if (!customer) {
      throw new NotFoundError(`Customer '${id}' not found`);
    }
    return customer;
  }

  async listCustomers(filter: CustomerFilter = {}, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const { customers, total } = await this.customerRepo.findAll(filter, skip, limit);
    return {
      customers,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  async softDeleteCustomer(id: string, userId: string): Promise<ICustomer> {
    await this.getCustomer(id);
    await this.customerRepo.update(id, { updatedBy: new Types.ObjectId(userId) });
    const deleted = await this.customerRepo.softDelete(id);
    return deleted!;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. CUSTOMER PRICE LISTS
  // ─────────────────────────────────────────────────────────────────────────────

  async upsertPriceList(dto: CreateCustomerPriceListDTO, tenantId: string, userId: string): Promise<ICustomerPriceList> {
    if (dto.customerId) {
      await this.getCustomer(dto.customerId);
    }

    const variant = await ProductVariantModel.findById(new Types.ObjectId(dto.productVariantId));
    if (!variant) {
      throw new NotFoundError(`Product variant '${dto.productVariantId}' not found`);
    }

    const data: Partial<ICustomerPriceList> = {
      tenantId: new Types.ObjectId(tenantId),
      customerId: dto.customerId ? new Types.ObjectId(dto.customerId) : null,
      priceTier: dto.priceTier,
      productVariantId: new Types.ObjectId(dto.productVariantId),
      unitPrice: dto.unitPrice,
      minOrderQty: dto.minOrderQty ?? 1,
      discountPercent: dto.discountPercent ?? 0,
      currency: dto.currency || 'USD',
      validFrom: dto.validFrom ? new Date(dto.validFrom) : new Date(),
      validTo: dto.validTo ? new Date(dto.validTo) : undefined,
      notes: dto.notes,
      isActive: true,
      createdBy: new Types.ObjectId(userId),
      updatedBy: new Types.ObjectId(userId)
    };

    return this.priceListRepo.upsert(data);
  }

  async findBestPrice(variantId: string, orderQty: number = 1, customerId?: string, priceTier?: string) {
    return this.priceListRepo.findBestPrice(variantId, orderQty, customerId, priceTier);
  }

  async listPriceListForCustomer(customerId: string) {
    return this.priceListRepo.listForCustomer(customerId);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. QUOTATIONS
  // ─────────────────────────────────────────────────────────────────────────────

  async createQuotation(dto: CreateQuotationDTO, tenantId: string, userId: string): Promise<IQuotation> {
    await this.getCustomer(dto.customerId);

    const seq = await SequenceCounterModel.nextVal(tenantId, 'QT');
    const year = new Date().getFullYear();
    const quotationNumber = `QT-${year}-${String(seq).padStart(6, '0')}`;

    let subtotal = 0;
    let discountTotal = 0;
    let taxTotal = 0;

    const items = dto.items.map(item => {
      const discountPercent = item.discountPercent ?? 0;
      const taxRate = item.taxRate ?? 0;

      const rawItemSubtotal = item.quantity * item.unitPrice;
      const itemDiscountAmount = rawItemSubtotal * (discountPercent / 100);
      const discountedSubtotal = rawItemSubtotal - itemDiscountAmount;
      const itemTaxAmount = discountedSubtotal * (taxRate / 100);
      const itemTotal = discountedSubtotal + itemTaxAmount;

      subtotal += rawItemSubtotal;
      discountTotal += itemDiscountAmount;
      taxTotal += itemTaxAmount;

      return {
        productVariantId: new Types.ObjectId(item.productVariantId),
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discountPercent,
        taxRate,
        subtotal: discountedSubtotal,
        taxAmount: itemTaxAmount,
        total: itemTotal,
        notes: item.notes
      };
    });

    const grandTotal = subtotal - discountTotal + taxTotal;

    const quotation = await this.quotationRepo.create({
      tenantId: new Types.ObjectId(tenantId),
      quotationNumber,
      customerId: new Types.ObjectId(dto.customerId),
      status: 'draft',
      items: items as any,
      subtotal,
      discountTotal,
      taxTotal,
      grandTotal,
      currency: dto.currency || 'USD',
      exchangeRate: dto.exchangeRate ?? 1.0,
      issueDate: new Date(),
      validUntil: new Date(dto.validUntil),
      notes: dto.notes,
      createdBy: new Types.ObjectId(userId),
      updatedBy: new Types.ObjectId(userId)
    });

    return quotation;
  }

  async updateQuotationStatus(id: string, status: QuotationStatus, userId: string): Promise<IQuotation> {
    const quotation = await this.quotationRepo.findById(id);
    if (!quotation) throw new NotFoundError(`Quotation '${id}' not found`);

    const updated = await this.quotationRepo.update(id, {
      status,
      updatedBy: new Types.ObjectId(userId)
    });
    return updated!;
  }

  async getQuotation(id: string): Promise<IQuotation> {
    const q = await this.quotationRepo.findById(id);
    if (!q) throw new NotFoundError(`Quotation '${id}' not found`);
    return q;
  }

  async listQuotations(filter: QuotationFilter = {}, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const { quotations, total } = await this.quotationRepo.findAll(filter, skip, limit);
    return {
      quotations,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. SALES ORDERS
  // ─────────────────────────────────────────────────────────────────────────────

  async createSalesOrder(dto: CreateSalesOrderDTO, tenantId: string, userId: string): Promise<ISalesOrder> {
    const customer = await this.getCustomer(dto.customerId);

    const seq = await SequenceCounterModel.nextVal(tenantId, 'SO');
    const year = new Date().getFullYear();
    const orderNumber = `SO-${year}-${String(seq).padStart(6, '0')}`;

    let subtotal = 0;
    let discountTotal = 0;
    let taxTotal = 0;

    const items = dto.items.map(item => {
      const discountPercent = item.discountPercent ?? 0;
      const taxRate = item.taxRate ?? 0;

      const rawItemSubtotal = item.orderedQty * item.unitPrice;
      const itemDiscountAmount = rawItemSubtotal * (discountPercent / 100);
      const discountedSubtotal = rawItemSubtotal - itemDiscountAmount;
      const itemTaxAmount = discountedSubtotal * (taxRate / 100);
      const itemTotal = discountedSubtotal + itemTaxAmount;

      subtotal += rawItemSubtotal;
      discountTotal += itemDiscountAmount;
      taxTotal += itemTaxAmount;

      return {
        productVariantId: new Types.ObjectId(item.productVariantId),
        orderedQty: item.orderedQty,
        reservedQty: 0,
        shippedQty: 0,
        invoicedQty: 0,
        unitPrice: item.unitPrice,
        discountPercent,
        taxRate,
        subtotal: discountedSubtotal,
        taxAmount: itemTaxAmount,
        total: itemTotal,
        notes: item.notes
      };
    });

    const grandTotal = subtotal - discountTotal + taxTotal;

    const orderData: Partial<ISalesOrder> = {
      tenantId: new Types.ObjectId(tenantId),
      orderNumber,
      customerId: new Types.ObjectId(dto.customerId),
      warehouseId: new Types.ObjectId(dto.warehouseId),
      quotationId: dto.quotationId ? new Types.ObjectId(dto.quotationId) : null,
      status: 'draft',
      items: items as any,
      subtotal,
      discountTotal,
      taxTotal,
      grandTotal,
      currency: dto.currency || customer.currency || 'USD',
      exchangeRate: dto.exchangeRate ?? 1.0,
      paymentTerms: dto.paymentTerms || customer.paymentTerms || 'Net 30',
      orderDate: new Date(),
      expectedShipmentDate: new Date(dto.expectedShipmentDate),
      isBackorderAllowed: dto.isBackorderAllowed ?? customer.allowBackorder ?? false,
      notes: dto.notes,
      createdBy: new Types.ObjectId(userId),
      updatedBy: new Types.ObjectId(userId)
    };

    const order = await this.orderRepo.create(orderData);

    // If converted from Quotation, update Quotation status
    if (dto.quotationId) {
      await this.quotationRepo.update(dto.quotationId, {
        status: 'converted_to_so',
        convertedSalesOrderId: order._id as Types.ObjectId,
        updatedBy: new Types.ObjectId(userId)
      });
    }

    return order;
  }

  async confirmSalesOrder(id: string, userId: string, tenantId: string): Promise<ISalesOrder> {
    return withTransaction(async (session: ClientSession) => {
      const order = await this.orderRepo.findById(id, session);
      if (!order) throw new NotFoundError(`Sales Order '${id}' not found`);

      if (order.status !== 'draft') {
        throw new BadRequestError(`Cannot confirm order from status '${order.status}'. Must be 'draft'.`);
      }

      const customer = await this.customerRepo.findById(
        ((order.customerId as any)?._id || order.customerId).toString(),
        session
      );
      if (!customer) throw new NotFoundError('Customer not found');

      // 1. Credit Limit Check
      if (customer.creditLimit > 0) {
        const projectedBalance = customer.currentOutstandingBalance + order.grandTotal;
        if (projectedBalance > customer.creditLimit) {
          throw new BadRequestError(
            `Customer '${customer.name}' credit limit of ${customer.creditLimit} exceeded. Current outstanding balance: ${customer.currentOutstandingBalance}, Order Total: ${order.grandTotal}`
          );
        }
      }

      const warehouseIdStr = ((order.warehouseId as any)?._id || order.warehouseId).toString();

      // 2. Stock Reservation & Availability Check
      for (const item of order.items) {
        const variantIdStr = ((item.productVariantId as any)?._id || item.productVariantId).toString();
        const balance = await this.stockBalanceRepo.findBalance(variantIdStr, warehouseIdStr);
        const availableStock = balance ? balance.availableQuantity : 0;

        if (availableStock < item.orderedQty && !order.isBackorderAllowed) {
          throw new BadRequestError(
            `Insufficient available stock for variant '${variantIdStr}' in warehouse '${warehouseIdStr}'. Available: ${availableStock}, Required: ${item.orderedQty}`
          );
        }

        // Reserve stock
        const reserveQty = order.isBackorderAllowed ? Math.min(item.orderedQty, Math.max(0, availableStock)) : item.orderedQty;
        if (reserveQty > 0) {
          await this.stockLedgerService.reserveStock(
            variantIdStr,
            warehouseIdStr,
            reserveQty,
            tenantId,
            session
          );
          item.reservedQty = reserveQty;
        }
      }

      order.status = 'confirmed';
      order.confirmedBy = new Types.ObjectId(userId);
      order.confirmedAt = new Date();
      order.updatedBy = new Types.ObjectId(userId);

      const updated = await this.orderRepo.update(
        id,
        {
          status: 'confirmed',
          items: order.items,
          confirmedBy: order.confirmedBy,
          confirmedAt: order.confirmedAt,
          updatedBy: order.updatedBy
        },
        session
      );

      return updated!;
    });
  }

  async cancelSalesOrder(id: string, userId: string, tenantId: string): Promise<ISalesOrder> {
    return withTransaction(async (session: ClientSession) => {
      const order = await this.orderRepo.findById(id, session);
      if (!order) throw new NotFoundError(`Sales Order '${id}' not found`);

      if (['shipped', 'invoiced', 'paid', 'cancelled'].includes(order.status)) {
        throw new BadRequestError(`Cannot cancel order in status '${order.status}'`);
      }

      const warehouseIdStr = ((order.warehouseId as any)?._id || order.warehouseId).toString();

      // Release reserved stock
      for (const item of order.items) {
        if (item.reservedQty > 0) {
          const variantIdStr = ((item.productVariantId as any)?._id || item.productVariantId).toString();
          await this.stockLedgerService.releaseReservation(
            variantIdStr,
            warehouseIdStr,
            item.reservedQty,
            tenantId,
            session
          );
          item.reservedQty = 0;
        }
      }

      const updated = await this.orderRepo.update(
        id,
        {
          status: 'cancelled',
          items: order.items,
          updatedBy: new Types.ObjectId(userId)
        },
        session
      );

      return updated!;
    });
  }

  async getSalesOrder(id: string): Promise<ISalesOrder> {
    const order = await this.orderRepo.findById(id);
    if (!order) throw new NotFoundError(`Sales Order '${id}' not found`);
    return order;
  }

  async listSalesOrders(filter: SalesOrderFilter = {}, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const { orders, total } = await this.orderRepo.findAll(filter, skip, limit);
    return {
      orders,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. SHIPMENTS (DELIVERIES) & STOCK DEDUCTION
  // ─────────────────────────────────────────────────────────────────────────────

  async createShipment(
    salesOrderId: string,
    dto: CreateShipmentDTO,
    tenantId: string,
    userId: string
  ): Promise<IShipment> {
    return withTransaction(async (session: ClientSession) => {
      const order = await this.orderRepo.findById(salesOrderId, session);
      if (!order) throw new NotFoundError(`Sales Order '${salesOrderId}' not found`);

      if (!['confirmed', 'partially_shipped'].includes(order.status)) {
        throw new BadRequestError(
          `Cannot create shipment for order with status '${order.status}'. Must be 'confirmed' or 'partially_shipped'.`
        );
      }

      const seq = await SequenceCounterModel.nextVal(tenantId, 'SH');
      const year = new Date().getFullYear();
      const shipmentNumber = `SH-${year}-${String(seq).padStart(6, '0')}`;

      const warehouseIdStr = ((order.warehouseId as any)?._id || order.warehouseId).toString();
      const customerIdStr = ((order.customerId as any)?._id || order.customerId).toString();

      const orderItemsMap = new Map<string, any>(
        order.items.map(item => [((item.productVariantId as any)?._id || item.productVariantId).toString(), item])
      );

      const stockMovementIds: Types.ObjectId[] = [];
      const shipmentItems: any[] = [];

      for (const item of dto.items) {
        const variantIdStr = item.productVariantId;
        const orderItem = orderItemsMap.get(variantIdStr);
        if (!orderItem) {
          throw new BadRequestError(`Variant '${variantIdStr}' is not part of Sales Order ${order.orderNumber}`);
        }

        const remainingToShip = orderItem.orderedQty - orderItem.shippedQty;
        if (item.quantity > remainingToShip) {
          throw new BadRequestError(
            `Quantity ${item.quantity} exceeds remaining unshipped quantity ${remainingToShip} for variant '${variantIdStr}'`
          );
        }

        // Deduct reservation if it was reserved
        if (orderItem.reservedQty > 0) {
          const deductReserve = Math.min(orderItem.reservedQty, item.quantity);
          await this.stockLedgerService.releaseReservation(
            variantIdStr,
            warehouseIdStr,
            deductReserve,
            tenantId,
            session
          );
          orderItem.reservedQty -= deductReserve;
        }

        // Issue stock from warehouse
        const movement = await this.stockLedgerService.issueStock(
          {
            variantId: variantIdStr,
            warehouseId: warehouseIdStr,
            locationId: item.locationId,
            batchId: item.batchId,
            serialNumbers: item.serialNumbers,
            quantity: item.quantity,
            referenceType: 'SO',
            referenceId: order.orderNumber,
            performedBy: userId,
            notes: `Shipment ${shipmentNumber} for order ${order.orderNumber}`
          },
          tenantId,
          userId,
          session
        );

        stockMovementIds.push(movement._id as Types.ObjectId);
        orderItem.shippedQty += item.quantity;

        shipmentItems.push({
          productVariantId: new Types.ObjectId(variantIdStr),
          quantity: item.quantity,
          locationId: item.locationId ? new Types.ObjectId(item.locationId) : null,
          batchId: item.batchId ? new Types.ObjectId(item.batchId) : null,
          serialNumbers: item.serialNumbers || []
        });
      }

      const allShipped = order.items.every(it => it.shippedQty >= it.orderedQty);
      const newOrderStatus: SalesOrderStatus = allShipped ? 'shipped' : 'partially_shipped';

      await this.orderRepo.update(
        salesOrderId,
        {
          status: newOrderStatus,
          items: order.items,
          updatedBy: new Types.ObjectId(userId)
        },
        session
      );

      const shipment = await this.shipmentRepo.create(
        {
          tenantId: new Types.ObjectId(tenantId),
          shipmentNumber,
          salesOrderId: new Types.ObjectId(salesOrderId),
          customerId: new Types.ObjectId(customerIdStr),
          warehouseId: new Types.ObjectId(warehouseIdStr),
          carrier: dto.carrier,
          trackingNumber: dto.trackingNumber,
          shipmentDate: new Date(),
          status: 'in_transit',
          items: shipmentItems,
          stockMovementIds,
          notes: dto.notes,
          dispatchedBy: new Types.ObjectId(userId),
          createdBy: new Types.ObjectId(userId),
          updatedBy: new Types.ObjectId(userId)
        },
        session
      );

      return shipment;
    });
  }

  async getShipment(id: string): Promise<IShipment> {
    const sh = await this.shipmentRepo.findById(id);
    if (!sh) throw new NotFoundError(`Shipment '${id}' not found`);
    return sh;
  }

  async listShipments(filter: ShipmentFilter = {}, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const { shipments, total } = await this.shipmentRepo.findAll(filter, skip, limit);
    return {
      shipments,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 6. SALES INVOICES & PAYMENTS
  // ─────────────────────────────────────────────────────────────────────────────

  async createSalesInvoice(
    salesOrderId: string,
    dto: CreateSalesInvoiceDTO,
    tenantId: string,
    userId: string
  ): Promise<ISalesInvoice> {
    return withTransaction(async (session: ClientSession) => {
      const order = await this.orderRepo.findById(salesOrderId, session);
      if (!order) throw new NotFoundError(`Sales Order '${salesOrderId}' not found`);

      if (['draft', 'cancelled'].includes(order.status)) {
        throw new BadRequestError(`Cannot invoice order in status '${order.status}'`);
      }

      const seq = await SequenceCounterModel.nextVal(tenantId, 'SINV');
      const year = new Date().getFullYear();
      const invoiceNumber = `SINV-${year}-${String(seq).padStart(6, '0')}`;

      const customerIdStr = ((order.customerId as any)?._id || order.customerId).toString();

      let subtotal = 0;
      let discountTotal = 0;
      let taxTotal = 0;

      const orderItemsMap = new Map<string, any>(
        order.items.map(item => [((item.productVariantId as any)?._id || item.productVariantId).toString(), item])
      );

      const invoiceItems = dto.items.map(item => {
        const orderItem = orderItemsMap.get(item.productVariantId);
        if (!orderItem) {
          throw new BadRequestError(`Variant '${item.productVariantId}' is not part of Sales Order ${order.orderNumber}`);
        }

        const remainingToInvoice = orderItem.orderedQty - orderItem.invoicedQty;
        if (item.quantity > remainingToInvoice) {
          throw new BadRequestError(
            `Invoice quantity ${item.quantity} exceeds remaining un-invoiced quantity ${remainingToInvoice}`
          );
        }

        const discountPercent = item.discountPercent ?? orderItem.discountPercent ?? 0;
        const taxRate = item.taxRate ?? orderItem.taxRate ?? 0;

        const rawItemSubtotal = item.quantity * item.unitPrice;
        const itemDiscountAmount = rawItemSubtotal * (discountPercent / 100);
        const discountedSubtotal = rawItemSubtotal - itemDiscountAmount;
        const itemTaxAmount = discountedSubtotal * (taxRate / 100);
        const itemTotal = discountedSubtotal + itemTaxAmount;

        subtotal += rawItemSubtotal;
        discountTotal += itemDiscountAmount;
        taxTotal += itemTaxAmount;

        orderItem.invoicedQty += item.quantity;

        return {
          productVariantId: new Types.ObjectId(item.productVariantId),
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          discountPercent,
          taxRate,
          subtotal: discountedSubtotal,
          taxAmount: itemTaxAmount,
          total: itemTotal
        };
      });

      const grandTotal = subtotal - discountTotal + taxTotal;

      const invoice = await this.invoiceRepo.create(
        {
          tenantId: new Types.ObjectId(tenantId),
          invoiceNumber,
          salesOrderId: new Types.ObjectId(salesOrderId),
          shipmentId: dto.shipmentId ? new Types.ObjectId(dto.shipmentId) : null,
          customerId: new Types.ObjectId(customerIdStr),
          invoiceDate: new Date(),
          dueDate: new Date(dto.dueDate),
          items: invoiceItems as any,
          subtotal,
          discountTotal,
          taxTotal,
          grandTotal,
          currency: order.currency,
          exchangeRate: order.exchangeRate,
          paidAmount: 0,
          status: 'unpaid',
          notes: dto.notes,
          createdBy: new Types.ObjectId(userId),
          updatedBy: new Types.ObjectId(userId)
        },
        session
      );

      // Increment customer outstanding balance
      await this.customerRepo.adjustBalance(customerIdStr, grandTotal, session);

      // Check if order fully invoiced
      const allInvoiced = order.items.every(it => it.invoicedQty >= it.orderedQty);
      if (allInvoiced && order.status !== 'paid') {
        await this.orderRepo.update(salesOrderId, { status: 'invoiced', items: order.items }, session);
      } else {
        await this.orderRepo.update(salesOrderId, { items: order.items }, session);
      }

      return invoice;
    });
  }

  async recordPayment(
    invoiceId: string,
    amount: number,
    userId: string
  ): Promise<ISalesInvoice> {
    return withTransaction(async (session: ClientSession) => {
      const invoice = await this.invoiceRepo.findById(invoiceId, session);
      if (!invoice) throw new NotFoundError(`Sales Invoice '${invoiceId}' not found`);

      if (amount <= 0) {
        throw new BadRequestError('Payment amount must be greater than zero');
      }

      const remainingDue = invoice.grandTotal - invoice.paidAmount;
      if (amount > remainingDue) {
        throw new BadRequestError(
          `Payment amount ${amount} exceeds remaining due amount ${remainingDue}`
        );
      }

      const newPaidAmount = invoice.paidAmount + amount;
      const newStatus = newPaidAmount >= invoice.grandTotal ? 'paid' : 'partially_paid';

      const customerIdStr = ((invoice.customerId as any)?._id || invoice.customerId).toString();

      // Decrement customer outstanding balance
      await this.customerRepo.adjustBalance(customerIdStr, -amount, session);

      const updatedInvoice = await this.invoiceRepo.update(
        invoiceId,
        {
          paidAmount: newPaidAmount,
          status: newStatus,
          updatedBy: new Types.ObjectId(userId)
        },
        session
      );

      // Check if Sales Order should be transitioned to 'paid'
      if (newStatus === 'paid') {
        const salesOrderIdStr = ((invoice.salesOrderId as any)?._id || invoice.salesOrderId).toString();
        const { invoices } = await this.invoiceRepo.findAll({ salesOrderId: salesOrderIdStr });
        const allInvoicesPaid = invoices.every(inv =>
          inv._id.toString() === invoiceId ? true : inv.status === 'paid'
        );
        if (allInvoicesPaid) {
          await this.orderRepo.update(salesOrderIdStr, { status: 'paid' }, session);
        }
      }

      return updatedInvoice!;
    });
  }

  async getSalesInvoice(id: string): Promise<ISalesInvoice> {
    const inv = await this.invoiceRepo.findById(id);
    if (!inv) throw new NotFoundError(`Sales Invoice '${id}' not found`);
    return inv;
  }

  async listSalesInvoices(filter: SalesInvoiceFilter = {}, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const { invoices, total } = await this.invoiceRepo.findAll(filter, skip, limit);
    return {
      invoices,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 7. SALES RETURNS & CREDIT NOTES
  // ─────────────────────────────────────────────────────────────────────────────

  async processSalesReturn(
    salesOrderId: string,
    dto: ProcessSalesReturnDTO,
    tenantId: string,
    userId: string
  ): Promise<ISalesReturn> {
    return withTransaction(async (session: ClientSession) => {
      const order = await this.orderRepo.findById(salesOrderId, session);
      if (!order) throw new NotFoundError(`Sales Order '${salesOrderId}' not found`);

      const seq = await SequenceCounterModel.nextVal(tenantId, 'RET');
      const cnSeq = await SequenceCounterModel.nextVal(tenantId, 'CN');
      const year = new Date().getFullYear();
      const returnNumber = `RET-${year}-${String(seq).padStart(6, '0')}`;
      const creditNoteNumber = `CN-${year}-${String(cnSeq).padStart(6, '0')}`;

      const customerIdStr = ((order.customerId as any)?._id || order.customerId).toString();
      const stockMovementIds: Types.ObjectId[] = [];
      let totalCreditAmount = 0;

      const returnItems = [];

      for (const item of dto.items) {
        const itemSubtotal = item.returnedQty * item.unitRefundAmount;
        totalCreditAmount += itemSubtotal;

        // If restock is true and item condition is good, receive it back into the warehouse
        if (item.restock !== false && item.condition === 'good') {
          const movement = await this.stockLedgerService.receiveStock(
            {
              variantId: item.productVariantId,
              warehouseId: dto.warehouseId,
              quantity: item.returnedQty,
              unitCost: item.unitRefundAmount,
              referenceType: 'SO',
              referenceId: returnNumber,
              performedBy: userId,
              notes: `Sales Return ${returnNumber} from ${order.orderNumber}`
            },
            tenantId,
            userId,
            session
          );
          stockMovementIds.push(movement._id as Types.ObjectId);
        }

        returnItems.push({
          productVariantId: new Types.ObjectId(item.productVariantId),
          returnedQty: item.returnedQty,
          restock: item.restock !== false,
          condition: item.condition || 'good',
          reason: item.reason,
          unitRefundAmount: item.unitRefundAmount,
          subtotal: itemSubtotal
        });
      }

      // Offset customer's outstanding balance with Credit Note amount
      await this.customerRepo.adjustBalance(customerIdStr, -totalCreditAmount, session);

      const salesReturn = await this.returnRepo.create(
        {
          tenantId: new Types.ObjectId(tenantId),
          returnNumber,
          salesOrderId: new Types.ObjectId(salesOrderId),
          salesInvoiceId: dto.salesInvoiceId ? new Types.ObjectId(dto.salesInvoiceId) : null,
          customerId: new Types.ObjectId(customerIdStr),
          warehouseId: new Types.ObjectId(dto.warehouseId),
          creditNoteNumber,
          creditAmount: totalCreditAmount,
          status: 'completed',
          items: returnItems as any,
          stockMovementIds,
          notes: dto.notes,
          processedBy: new Types.ObjectId(userId),
          createdBy: new Types.ObjectId(userId),
          updatedBy: new Types.ObjectId(userId)
        },
        session
      );

      return salesReturn;
    });
  }

  async getSalesReturn(id: string): Promise<ISalesReturn> {
    const ret = await this.returnRepo.findById(id);
    if (!ret) throw new NotFoundError(`Sales Return '${id}' not found`);
    return ret;
  }

  async listSalesReturns(filter: SalesReturnFilter = {}, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const { returns, total } = await this.returnRepo.findAll(filter, skip, limit);
    return {
      returns,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }
}
