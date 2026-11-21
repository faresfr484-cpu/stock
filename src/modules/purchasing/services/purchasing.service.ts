import { ClientSession, Types } from 'mongoose';
import { SupplierRepository, SupplierFilter } from '../repositories/supplier.repository';
import { SupplierPriceListRepository } from '../repositories/supplier-price-list.repository';
import { PurchaseRequestRepository, PurchaseRequestFilter } from '../repositories/purchase-request.repository';
import { PurchaseOrderRepository, PurchaseOrderFilter } from '../repositories/purchase-order.repository';
import { GoodsReceiptRepository } from '../repositories/goods-receipt.repository';
import { SupplierInvoiceRepository } from '../repositories/supplier-invoice.repository';
import { SequenceCounterModel } from '../../inventory/models/sequence-counter.model';
import { StockLedgerService } from '../../inventory/services/stock-ledger.service';
import { BatchRepository } from '../../inventory/repositories/batch.repository';
import { WarehouseRepository } from '../../warehouses/repositories/warehouse.repository';
import { ProductVariantModel } from '../../products/models/product-variant.model';
import { StockBalanceModel } from '../../inventory/models/stock-balance.model';
import { withTransaction } from '../../../core/database/transaction';
import { ISupplier } from '../models/supplier.model';
import { ISupplierPriceList } from '../models/supplier-price-list.model';
import { IPurchaseRequest } from '../models/purchase-request.model';
import { IPurchaseOrder, PurchaseOrderStatus } from '../models/purchase-order.model';
import { IGoodsReceipt } from '../models/goods-receipt.model';
import { ISupplierInvoice, IThreeWayMatchDetail, ThreeWayMatchStatus } from '../models/supplier-invoice.model';
import { BadRequestError, NotFoundError, ConflictError } from '../../../core/errors/app-error';

export interface CreateSupplierDTO {
  name: string;
  code: string;
  email: string;
  phone?: string;
  address?: any;
  contactPerson?: any;
  taxId?: string;
  currency?: string;
  paymentTerms?: string;
  leadTimeDays?: number;
  rating?: number;
}

export interface CreatePriceListDTO {
  supplierId: string;
  productVariantId: string;
  supplierProductCode?: string;
  unitPrice: number;
  currency?: string;
  minOrderQty?: number;
  leadTimeDays?: number;
  validFrom?: Date | string;
  validTo?: Date | string;
  notes?: string;
}

export interface CreatePurchaseRequestDTO {
  departmentId: string;
  requiredDate: Date | string;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  notes?: string;
  items: Array<{
    productVariantId: string;
    requestedQty: number;
    estimatedUnitCost?: number;
    notes?: string;
  }>;
}

export interface CreatePurchaseOrderDTO {
  supplierId: string;
  warehouseId: string;
  expectedDeliveryDate: Date | string;
  paymentTerms?: string;
  currency?: string;
  purchaseRequestId?: string;
  notes?: string;
  items: Array<{
    productVariantId: string;
    orderedQty: number;
    unitPrice: number;
    taxRate?: number;
  }>;
}

export interface ReceiveGoodsDTO {
  deliveryNoteNumber?: string;
  notes?: string;
  items: Array<{
    productVariantId: string;
    locationId?: string;
    batchNumber?: string;
    expiryDate?: Date | string;
    serialNumbers?: string[];
    receivedQty: number;
    acceptedQty: number;
    rejectedQty?: number;
    rejectionReason?: string;
    unitCost?: number;
  }>;
}

export interface CreateSupplierInvoiceDTO {
  invoiceNumber: string;
  invoiceDate: Date | string;
  dueDate: Date | string;
  goodsReceiptId?: string;
  notes?: string;
  items: Array<{
    productVariantId: string;
    billedQty: number;
    unitPrice: number;
    taxRate?: number;
  }>;
}

export class PurchasingService {
  private supplierRepo = new SupplierRepository();
  private priceListRepo = new SupplierPriceListRepository();
  private requestRepo = new PurchaseRequestRepository();
  private orderRepo = new PurchaseOrderRepository();
  private receiptRepo = new GoodsReceiptRepository();
  private invoiceRepo = new SupplierInvoiceRepository();
  private warehouseRepo = new WarehouseRepository();
  private batchRepo = new BatchRepository();
  private stockLedgerService = new StockLedgerService();

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. SUPPLIERS CRUD
  // ─────────────────────────────────────────────────────────────────────────────

  async createSupplier(dto: CreateSupplierDTO, tenantId: string, userId: string): Promise<ISupplier> {
    const existing = await this.supplierRepo.findByCode(dto.code);
    if (existing) {
      throw new ConflictError(`Supplier with code '${dto.code.toUpperCase()}' already exists`);
    }

    const data: Partial<ISupplier> = {
      tenantId: new Types.ObjectId(tenantId),
      name: dto.name.trim(),
      code: dto.code.toUpperCase().trim(),
      email: dto.email.toLowerCase().trim(),
      phone: dto.phone,
      address: dto.address,
      contactPerson: dto.contactPerson,
      taxId: dto.taxId,
      currency: dto.currency || 'USD',
      paymentTerms: dto.paymentTerms || 'Net 30',
      leadTimeDays: dto.leadTimeDays ?? 7,
      rating: dto.rating ?? 5,
      score: {
        onTimeDeliveryRate: 100,
        qualityPassRate: 100,
        overallScore: 100,
        totalReceiptsCount: 0
      },
      isActive: true,
      isDeleted: false,
      createdBy: new Types.ObjectId(userId),
      updatedBy: new Types.ObjectId(userId)
    };

    return this.supplierRepo.create(data);
  }

  async listSuppliers(filter: SupplierFilter = {}, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const { suppliers, total } = await this.supplierRepo.findAll(filter, skip, limit);
    return {
      suppliers,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  async getSupplier(id: string): Promise<ISupplier> {
    const supplier = await this.supplierRepo.findById(id);
    if (!supplier || supplier.isDeleted) {
      throw new NotFoundError(`Supplier '${id}' not found`);
    }
    return supplier;
  }

  async updateSupplier(id: string, dto: Partial<CreateSupplierDTO>, userId: string): Promise<ISupplier> {
    const supplier = await this.getSupplier(id);
    const updated = await this.supplierRepo.update(id, {
      ...dto,
      updatedBy: new Types.ObjectId(userId)
    });
    if (!updated) {
      throw new NotFoundError(`Supplier '${id}' not found`);
    }
    return updated;
  }

  async softDeleteSupplier(id: string, userId: string): Promise<ISupplier> {
    await this.getSupplier(id);
    await this.supplierRepo.update(id, { updatedBy: new Types.ObjectId(userId) });
    const deleted = await this.supplierRepo.softDelete(id);
    if (!deleted) {
      throw new NotFoundError(`Supplier '${id}' not found`);
    }
    return deleted;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. SUPPLIER PRICE LISTS
  // ─────────────────────────────────────────────────────────────────────────────

  async upsertPriceList(dto: CreatePriceListDTO, tenantId: string, userId: string): Promise<ISupplierPriceList> {
    await this.getSupplier(dto.supplierId);

    const variant = await ProductVariantModel.findById(new Types.ObjectId(dto.productVariantId));
    if (!variant) {
      throw new NotFoundError(`Product variant '${dto.productVariantId}' not found`);
    }

    const data: Partial<ISupplierPriceList> = {
      tenantId: new Types.ObjectId(tenantId),
      supplierId: new Types.ObjectId(dto.supplierId),
      productVariantId: new Types.ObjectId(dto.productVariantId),
      supplierProductCode: dto.supplierProductCode,
      unitPrice: dto.unitPrice,
      currency: dto.currency || 'USD',
      minOrderQty: dto.minOrderQty ?? 1,
      leadTimeDays: dto.leadTimeDays,
      validFrom: dto.validFrom ? new Date(dto.validFrom) : new Date(),
      validTo: dto.validTo ? new Date(dto.validTo) : undefined,
      notes: dto.notes,
      isActive: true,
      createdBy: new Types.ObjectId(userId),
      updatedBy: new Types.ObjectId(userId)
    };

    return this.priceListRepo.upsert(data);
  }

  async listPriceListForVariant(variantId: string) {
    return this.priceListRepo.listForVariant(variantId);
  }

  async listPriceListForSupplier(supplierId: string) {
    return this.priceListRepo.listForSupplier(supplierId);
  }

  async findBestPriceForVariant(variantId: string, orderQty: number = 1) {
    return this.priceListRepo.findBestPriceForVariant(variantId, orderQty);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. PURCHASE REQUESTS
  // ─────────────────────────────────────────────────────────────────────────────

  async createPurchaseRequest(dto: CreatePurchaseRequestDTO, tenantId: string, userId: string): Promise<IPurchaseRequest> {
    const seq = await SequenceCounterModel.nextVal(tenantId, 'PR');
    const year = new Date().getFullYear();
    const requestNumber = `PR-${year}-${String(seq).padStart(6, '0')}`;

    const items = dto.items.map(item => ({
      productVariantId: new Types.ObjectId(item.productVariantId),
      requestedQty: item.requestedQty,
      estimatedUnitCost: item.estimatedUnitCost,
      notes: item.notes
    }));

    const data: Partial<IPurchaseRequest> = {
      tenantId: new Types.ObjectId(tenantId),
      requestNumber,
      departmentId: new Types.ObjectId(dto.departmentId),
      requestedBy: new Types.ObjectId(userId),
      status: 'draft',
      priority: dto.priority || 'medium',
      requiredDate: new Date(dto.requiredDate),
      items: items as any,
      notes: dto.notes
    };

    return this.requestRepo.create(data);
  }

  async submitPurchaseRequest(id: string): Promise<IPurchaseRequest> {
    const pr = await this.requestRepo.findById(id);
    if (!pr) throw new NotFoundError(`Purchase Request '${id}' not found`);
    if (pr.status !== 'draft') {
      throw new BadRequestError(`Only 'draft' requests can be submitted. Current status: '${pr.status}'`);
    }

    const updated = await this.requestRepo.update(id, { status: 'pending_approval' });
    return updated!;
  }

  async approvePurchaseRequest(id: string, userId: string, notes?: string): Promise<IPurchaseRequest> {
    const pr = await this.requestRepo.findById(id);
    if (!pr) throw new NotFoundError(`Purchase Request '${id}' not found`);
    if (pr.status !== 'pending_approval' && pr.status !== 'draft') {
      throw new BadRequestError(`Request cannot be approved from status '${pr.status}'`);
    }

    const updated = await this.requestRepo.update(id, {
      status: 'approved',
      approvedBy: new Types.ObjectId(userId),
      approvedAt: new Date(),
      approvalNotes: notes
    });
    return updated!;
  }

  async rejectPurchaseRequest(id: string, reason: string): Promise<IPurchaseRequest> {
    const pr = await this.requestRepo.findById(id);
    if (!pr) throw new NotFoundError(`Purchase Request '${id}' not found`);

    const updated = await this.requestRepo.update(id, {
      status: 'rejected',
      rejectionReason: reason
    });
    return updated!;
  }

  async listPurchaseRequests(filter: PurchaseRequestFilter = {}, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const { requests, total } = await this.requestRepo.findAll(filter, skip, limit);
    return {
      requests,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  async getPurchaseRequest(id: string): Promise<IPurchaseRequest> {
    const pr = await this.requestRepo.findById(id);
    if (!pr) throw new NotFoundError(`Purchase Request '${id}' not found`);
    return pr;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. PURCHASE ORDERS
  // ─────────────────────────────────────────────────────────────────────────────

  async createPurchaseOrder(dto: CreatePurchaseOrderDTO, tenantId: string, userId: string): Promise<IPurchaseOrder> {
    const supplier = await this.getSupplier(dto.supplierId);
    const warehouse = await this.warehouseRepo.findById(dto.warehouseId);
    if (!warehouse || !warehouse.isActive) {
      throw new NotFoundError(`Warehouse '${dto.warehouseId}' not found or inactive`);
    }

    const seq = await SequenceCounterModel.nextVal(tenantId, 'PO');
    const year = new Date().getFullYear();
    const orderNumber = `PO-${year}-${String(seq).padStart(6, '0')}`;

    let subtotal = 0;
    let taxTotal = 0;

    const items = dto.items.map(item => {
      const taxRate = item.taxRate ?? 0;
      const itemSubtotal = item.orderedQty * item.unitPrice;
      const itemTaxAmount = itemSubtotal * (taxRate / 100);
      const itemTotal = itemSubtotal + itemTaxAmount;

      subtotal += itemSubtotal;
      taxTotal += itemTaxAmount;

      return {
        productVariantId: new Types.ObjectId(item.productVariantId),
        orderedQty: item.orderedQty,
        receivedQty: 0,
        billedQty: 0,
        unitPrice: item.unitPrice,
        taxRate,
        subtotal: itemSubtotal,
        taxAmount: itemTaxAmount,
        total: itemTotal
      };
    });

    const grandTotal = subtotal + taxTotal;

    const data: Partial<IPurchaseOrder> = {
      tenantId: new Types.ObjectId(tenantId),
      orderNumber,
      supplierId: new Types.ObjectId(dto.supplierId),
      warehouseId: new Types.ObjectId(dto.warehouseId),
      status: 'draft',
      items: items as any,
      subtotal,
      taxTotal,
      grandTotal,
      currency: dto.currency || supplier.currency || 'USD',
      paymentTerms: dto.paymentTerms || supplier.paymentTerms || 'Net 30',
      orderDate: new Date(),
      expectedDeliveryDate: new Date(dto.expectedDeliveryDate),
      purchaseRequestId: dto.purchaseRequestId ? new Types.ObjectId(dto.purchaseRequestId) : null,
      notes: dto.notes,
      createdBy: new Types.ObjectId(userId),
      updatedBy: new Types.ObjectId(userId)
    };

    const po = await this.orderRepo.create(data);

    // If converted from a PR, update the PR record
    if (dto.purchaseRequestId) {
      await this.requestRepo.update(dto.purchaseRequestId, {
        status: 'converted_to_po',
        convertedPurchaseOrderId: po._id as Types.ObjectId
      });
    }

    return po;
  }

  async approvePurchaseOrder(id: string, userId: string): Promise<IPurchaseOrder> {
    const po = await this.orderRepo.findById(id);
    if (!po) throw new NotFoundError(`Purchase Order '${id}' not found`);
    if (!['draft', 'pending_approval'].includes(po.status)) {
      throw new BadRequestError(`Cannot approve PO from status '${po.status}'`);
    }

    const updated = await this.orderRepo.update(id, {
      status: 'approved',
      approvedBy: new Types.ObjectId(userId),
      approvedAt: new Date(),
      updatedBy: new Types.ObjectId(userId)
    });
    return updated!;
  }

  async issuePurchaseOrder(id: string, userId: string): Promise<IPurchaseOrder> {
    const po = await this.orderRepo.findById(id);
    if (!po) throw new NotFoundError(`Purchase Order '${id}' not found`);
    if (po.status !== 'approved') {
      throw new BadRequestError(`PO must be in 'approved' status before issuing. Current status: '${po.status}'`);
    }

    const updated = await this.orderRepo.update(id, {
      status: 'issued',
      updatedBy: new Types.ObjectId(userId)
    });
    return updated!;
  }

  async cancelPurchaseOrder(id: string, userId: string): Promise<IPurchaseOrder> {
    const po = await this.orderRepo.findById(id);
    if (!po) throw new NotFoundError(`Purchase Order '${id}' not found`);
    if (['partially_received', 'received', 'billed', 'closed', 'cancelled'].includes(po.status)) {
      throw new BadRequestError(`Cannot cancel PO with status '${po.status}'`);
    }

    const updated = await this.orderRepo.update(id, {
      status: 'cancelled',
      updatedBy: new Types.ObjectId(userId)
    });
    return updated!;
  }

  async listPurchaseOrders(filter: PurchaseOrderFilter = {}, page: number = 1, limit: number = 20) {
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

  async getPurchaseOrder(id: string): Promise<IPurchaseOrder> {
    const po = await this.orderRepo.findById(id);
    if (!po) throw new NotFoundError(`Purchase Order '${id}' not found`);
    return po;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. GOODS RECEIPTS & STOCK LINK
  // ─────────────────────────────────────────────────────────────────────────────

  async receiveGoods(poId: string, dto: ReceiveGoodsDTO, tenantId: string, userId: string): Promise<IGoodsReceipt> {
    return withTransaction(async (session: ClientSession) => {
      const po = await this.orderRepo.findById(poId, session);
      if (!po) throw new NotFoundError(`Purchase Order '${poId}' not found`);

      if (!['issued', 'partially_received'].includes(po.status)) {
        throw new BadRequestError(
          `Cannot receive goods for PO in status '${po.status}'. Must be 'issued' or 'partially_received'.`
        );
      }

      const seq = await SequenceCounterModel.nextVal(tenantId, 'GRN');
      const year = new Date().getFullYear();
      const receiptNumber = `GRN-${year}-${String(seq).padStart(6, '0')}`;

      const stockMovementIds: Types.ObjectId[] = [];
      const receiptItems: any[] = [];
      const poItemsMap = new Map<string, any>(
        po.items.map(item => [((item.productVariantId as any)?._id || item.productVariantId).toString(), item])
      );

      const targetWarehouseId = ((po.warehouseId as any)?._id || po.warehouseId).toString();
      const supplierId = ((po.supplierId as any)?._id || po.supplierId).toString();

      let totalAccepted = 0;
      let totalRejected = 0;

      for (const item of dto.items) {
        const variantIdStr = item.productVariantId;
        const poItem = poItemsMap.get(variantIdStr);
        if (!poItem) {
          throw new BadRequestError(`Product variant '${variantIdStr}' is not part of PO ${po.orderNumber}`);
        }

        const acceptedQty = item.acceptedQty;
        const rejectedQty = item.rejectedQty ?? 0;
        const unitCost = item.unitCost ?? poItem.unitPrice;

        totalAccepted += acceptedQty;
        totalRejected += rejectedQty;

        // Check or Create Batch if batchNumber provided
        let batchId: string | undefined;
        if (item.batchNumber) {
          const normBatchNum = item.batchNumber.toUpperCase().trim();
          const existingBatch = await this.batchRepo.findByBatchNumber(variantIdStr, normBatchNum, session);
          if (existingBatch) {
            batchId = existingBatch._id.toString();
          } else {
            const batchDoc = await this.batchRepo.create(
              {
                tenantId: new Types.ObjectId(tenantId),
                batchNumber: normBatchNum,
                productVariantId: new Types.ObjectId(variantIdStr),
                expiryDate: item.expiryDate ? new Date(item.expiryDate) : undefined,
                supplierId: new Types.ObjectId(supplierId),
                isQuarantined: false
              },
              session
            );
            batchId = batchDoc._id.toString();
          }
        }

        // Only received/accepted stock increases inventory
        if (acceptedQty > 0) {
          const movement = await this.stockLedgerService.receiveStock(
            {
              variantId: variantIdStr,
              warehouseId: targetWarehouseId,
              locationId: item.locationId,
              batchId,
              serialNumbers: item.serialNumbers,
              quantity: acceptedQty,
              unitCost,
              referenceType: 'PO',
              referenceId: po.orderNumber,
              performedBy: userId,
              notes: `Goods Receipt ${receiptNumber} against ${po.orderNumber}`
            },
            tenantId,
            userId,
            session
          );
          stockMovementIds.push(movement._id as Types.ObjectId);
        }

        // Update received quantity on PO item
        poItem.receivedQty += acceptedQty;

        receiptItems.push({
          productVariantId: new Types.ObjectId(variantIdStr),
          locationId: item.locationId ? new Types.ObjectId(item.locationId) : null,
          batchNumber: item.batchNumber,
          expiryDate: item.expiryDate ? new Date(item.expiryDate) : undefined,
          serialNumbers: item.serialNumbers || [],
          receivedQty: item.receivedQty,
          acceptedQty,
          rejectedQty,
          rejectionReason: item.rejectionReason,
          unitCost
        });
      }

      // Check if all items are fully received
      const allFullyReceived = po.items.every(item => item.receivedQty >= item.orderedQty);
      const newPoStatus: PurchaseOrderStatus = allFullyReceived ? 'received' : 'partially_received';

      await this.orderRepo.update(
        poId,
        {
          status: newPoStatus,
          items: po.items,
          actualDeliveryDate: new Date(),
          updatedBy: new Types.ObjectId(userId)
        },
        session
      );

      // Create GoodsReceipt doc
      const qcStatus = totalRejected === 0 ? 'passed' : totalAccepted === 0 ? 'failed' : 'partially_passed';
      const receipt = await this.receiptRepo.create(
        {
          tenantId: new Types.ObjectId(tenantId),
          receiptNumber,
          purchaseOrderId: new Types.ObjectId(poId),
          supplierId: new Types.ObjectId(supplierId),
          warehouseId: new Types.ObjectId(targetWarehouseId),
          receivedDate: new Date(),
          deliveryNoteNumber: dto.deliveryNoteNumber,
          items: receiptItems,
          receivedBy: new Types.ObjectId(userId),
          stockMovementIds,
          qcStatus,
          notes: dto.notes
        },
        session
      );

      // Update Supplier scoring
      await this.updateSupplierScore(supplierId, new Date(), po.expectedDeliveryDate, totalAccepted, totalRejected);

      return receipt;
    });
  }

  async listGoodsReceipts(filter: { supplierId?: string; purchaseOrderId?: string; warehouseId?: string } = {}, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const { receipts, total } = await this.receiptRepo.findAll(filter, skip, limit);
    return {
      receipts,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  async getGoodsReceipt(id: string): Promise<IGoodsReceipt> {
    const receipt = await this.receiptRepo.findById(id);
    if (!receipt) throw new NotFoundError(`Goods Receipt '${id}' not found`);
    return receipt;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 6. SUPPLIER INVOICE & 3-WAY MATCHING
  // ─────────────────────────────────────────────────────────────────────────────

  async createSupplierInvoice(poId: string, dto: CreateSupplierInvoiceDTO, tenantId: string, userId: string): Promise<ISupplierInvoice> {
    return withTransaction(async (session: ClientSession) => {
      const po = await this.orderRepo.findById(poId, session);
      if (!po) throw new NotFoundError(`Purchase Order '${poId}' not found`);

      const supplierId = ((po.supplierId as any)?._id || po.supplierId).toString();

      // Check duplicate supplier invoice #
      const existingInv = await this.invoiceRepo.findBySupplierInvoiceNumber(supplierId, dto.invoiceNumber);
      if (existingInv) {
        throw new ConflictError(`Invoice '${dto.invoiceNumber}' has already been registered for this supplier`);
      }

      // Check Goods Receipt if specified
      let grnItemsMap = new Map<string, number>();
      if (dto.goodsReceiptId) {
        const grn = await this.receiptRepo.findById(dto.goodsReceiptId, session);
        if (grn) {
          for (const item of grn.items) {
            const vId = ((item.productVariantId as any)?._id || item.productVariantId).toString();
            grnItemsMap.set(vId, (grnItemsMap.get(vId) ?? 0) + item.acceptedQty);
          }
        }
      } else {
        // If no single GRN specified, sum all accepted quantities across all receipts for this PO
        const receipts = await this.receiptRepo.findByPurchaseOrder(poId);
        for (const grn of receipts) {
          for (const item of grn.items) {
            const vId = ((item.productVariantId as any)?._id || item.productVariantId).toString();
            grnItemsMap.set(vId, (grnItemsMap.get(vId) ?? 0) + item.acceptedQty);
          }
        }
      }

      const seq = await SequenceCounterModel.nextVal(tenantId, 'PINV');
      const year = new Date().getFullYear();
      const systemInvoiceNumber = `PINV-${year}-${String(seq).padStart(6, '0')}`;

      let subtotal = 0;
      let taxTotal = 0;
      const poItemsMap = new Map<string, any>(
        po.items.map(item => [((item.productVariantId as any)?._id || item.productVariantId).toString(), item])
      );

      const matchDetails: IThreeWayMatchDetail[] = [];
      let hasQuantityVariance = false;
      let hasPriceVariance = false;

      const invoiceItems = dto.items.map(item => {
        const variantIdStr = item.productVariantId;
        const poItem = poItemsMap.get(variantIdStr);
        if (!poItem) {
          throw new BadRequestError(`Variant '${variantIdStr}' is not on PO ${po.orderNumber}`);
        }

        const taxRate = item.taxRate ?? poItem.taxRate ?? 0;
        const itemSubtotal = item.billedQty * item.unitPrice;
        const itemTax = itemSubtotal * (taxRate / 100);
        const itemTotal = itemSubtotal + itemTax;

        subtotal += itemSubtotal;
        taxTotal += itemTax;

        // 3-Way Match Calculations
        const poQty = poItem.orderedQty;
        const poPrice = poItem.unitPrice;
        const grnQty = grnItemsMap.get(variantIdStr) ?? poItem.receivedQty ?? 0;
        const invQty = item.billedQty;
        const invPrice = item.unitPrice;

        const qtyVariance = invQty - grnQty;
        const priceVariance = invPrice - poPrice;

        let status: 'matched' | 'quantity_variance' | 'price_variance' = 'matched';
        if (Math.abs(qtyVariance) > 0.0001 && invQty > grnQty) {
          status = 'quantity_variance';
          hasQuantityVariance = true;
        } else if (Math.abs(priceVariance) > 0.01 && invPrice > poPrice) {
          status = 'price_variance';
          hasPriceVariance = true;
        }

        matchDetails.push({
          productVariantId: new Types.ObjectId(variantIdStr),
          poQty,
          poPrice,
          grnQty,
          invQty,
          invPrice,
          qtyVariance,
          priceVariance,
          status
        });

        // Accumulate billedQty on PO
        poItem.billedQty += item.billedQty;

        return {
          productVariantId: new Types.ObjectId(variantIdStr),
          billedQty: item.billedQty,
          unitPrice: item.unitPrice,
          taxRate,
          subtotal: itemSubtotal,
          taxAmount: itemTax,
          total: itemTotal
        };
      });

      const grandTotal = subtotal + taxTotal;
      let matchStatus: ThreeWayMatchStatus = 'matched';
      if (hasQuantityVariance) {
        matchStatus = 'quantity_variance';
      } else if (hasPriceVariance) {
        matchStatus = 'price_variance';
      }

      // Check if PO is fully billed
      const allFullyBilled = po.items.every(item => item.billedQty >= item.orderedQty);
      if (allFullyBilled && po.status === 'received') {
        po.status = 'billed';
      }

      await this.orderRepo.update(poId, { items: po.items, status: po.status }, session);

      const invoice = await this.invoiceRepo.create(
        {
          tenantId: new Types.ObjectId(tenantId),
          invoiceNumber: dto.invoiceNumber.trim(),
          systemInvoiceNumber,
          supplierId: new Types.ObjectId(supplierId),
          purchaseOrderId: new Types.ObjectId(poId),
          goodsReceiptId: dto.goodsReceiptId ? new Types.ObjectId(dto.goodsReceiptId) : null,
          invoiceDate: new Date(dto.invoiceDate),
          dueDate: new Date(dto.dueDate),
          items: invoiceItems as any,
          subtotal,
          taxTotal,
          grandTotal,
          currency: po.currency,
          paymentStatus: 'unpaid',
          matchStatus,
          matchDetails,
          notes: dto.notes,
          createdBy: new Types.ObjectId(userId),
          updatedBy: new Types.ObjectId(userId)
        },
        session
      );

      return invoice;
    });
  }

  async listSupplierInvoices(filter: { supplierId?: string; purchaseOrderId?: string; matchStatus?: ThreeWayMatchStatus } = {}, page: number = 1, limit: number = 20) {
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

  async getSupplierInvoice(id: string): Promise<ISupplierInvoice> {
    const inv = await this.invoiceRepo.findById(id);
    if (!inv) throw new NotFoundError(`Supplier Invoice '${id}' not found`);
    return inv;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 7. AUTO-SUGGEST PURCHASE ORDERS FROM REORDER POINTS
  // ─────────────────────────────────────────────────────────────────────────────

  async autoSuggestPurchaseOrders(tenantId: string) {
    const tenantObjId = new Types.ObjectId(tenantId);

    // 1. Find all active variants
    const variants = await ProductVariantModel.find({
      tenantId: tenantObjId,
      isDeleted: false
    }).populate('productId');

    // 2. Query available stock totals per variant
    const balances = await StockBalanceModel.aggregate([
      { $match: { tenantId: tenantObjId } },
      {
        $group: {
          _id: '$productVariantId',
          totalAvailable: { $sum: '$availableQuantity' }
        }
      }
    ]);

    const balanceMap = new Map<string, number>();
    for (const b of balances) {
      balanceMap.set(b._id.toString(), b.totalAvailable);
    }

    const suggestionsBySupplier = new Map<string, { supplier: any; items: any[]; estimatedCost: number }>();

    for (const variant of variants) {
      const prod = variant.productId as any;
      const reorderPoint = prod?.reorderPoint ?? 0;
      const minStock = prod?.minStock ?? 0;
      const maxStock = prod?.maxStock ?? 0;
      const threshold = reorderPoint > 0 ? reorderPoint : minStock;

      if (threshold <= 0) continue;

      const currentAvailable = balanceMap.get(variant._id.toString()) ?? 0;
      if (currentAvailable <= threshold) {
        // Calculate needed quantity to reach maxStock or 2x reorderPoint
        const targetStock = maxStock > threshold ? maxStock : threshold * 2;
        const suggestedQty = Math.max(1, targetStock - currentAvailable);

        // Find best price from supplier price list
        const bestPriceDoc = await this.priceListRepo.findBestPriceForVariant(variant._id.toString(), suggestedQty);

        if (bestPriceDoc && bestPriceDoc.supplierId) {
          const supplier = bestPriceDoc.supplierId as any;
          const supplierIdStr = supplier._id.toString();

          if (!suggestionsBySupplier.has(supplierIdStr)) {
            suggestionsBySupplier.set(supplierIdStr, {
              supplier: {
                id: supplier._id,
                name: supplier.name,
                code: supplier.code,
                rating: supplier.rating,
                score: supplier.score
              },
              items: [],
              estimatedCost: 0
            });
          }

          const group = suggestionsBySupplier.get(supplierIdStr)!;
          const itemCost = suggestedQty * bestPriceDoc.unitPrice;
          group.estimatedCost += itemCost;
          group.items.push({
            variantId: variant._id,
            sku: variant.sku,
            name: variant.name,
            currentAvailable,
            reorderPoint: threshold,
            suggestedQty,
            unitPrice: bestPriceDoc.unitPrice,
            totalCost: itemCost
          });
        }
      }
    }

    return Array.from(suggestionsBySupplier.values());
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 8. SUPPLIER PERFORMANCE SCORING RECALCULATION
  // ─────────────────────────────────────────────────────────────────────────────

  private async updateSupplierScore(
    supplierId: string,
    actualDate: Date,
    expectedDate: Date,
    acceptedQty: number,
    rejectedQty: number
  ): Promise<void> {
    const supplier = await this.supplierRepo.findById(supplierId);
    if (!supplier) return;

    const count = (supplier.score?.totalReceiptsCount ?? 0) + 1;
    const isDeliveryOnTime = actualDate.getTime() <= expectedDate.getTime() ? 100 : 0;
    const totalReceiptUnits = acceptedQty + rejectedQty;
    const qualityRate = totalReceiptUnits > 0 ? (acceptedQty / totalReceiptUnits) * 100 : 100;

    // Moving average of score
    const oldOnTime = supplier.score?.onTimeDeliveryRate ?? 100;
    const oldQuality = supplier.score?.qualityPassRate ?? 100;

    const newOnTime = (oldOnTime * (count - 1) + isDeliveryOnTime) / count;
    const newQuality = (oldQuality * (count - 1) + qualityRate) / count;
    const overallScore = newOnTime * 0.5 + newQuality * 0.5;

    await this.supplierRepo.update(supplierId, {
      score: {
        onTimeDeliveryRate: Math.round(newOnTime * 10) / 10,
        qualityPassRate: Math.round(newQuality * 10) / 10,
        overallScore: Math.round(overallScore * 10) / 10,
        totalReceiptsCount: count
      }
    });
  }
}

