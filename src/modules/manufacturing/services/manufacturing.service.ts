import { ClientSession, Types } from 'mongoose';
import { WorkCenterRepository, WorkCenterFilter } from '../repositories/work-center.repository';
import { BillOfMaterialsRepository, BOMFilter } from '../repositories/bill-of-materials.repository';
import { WorkOrderRepository, WorkOrderFilter } from '../repositories/work-order.repository';
import { IWorkCenter, WorkCenterStatus } from '../models/work-center.model';
import { IBillOfMaterials } from '../models/bill-of-materials.model';
import { IWorkOrder } from '../models/work-order.model';
import { ProductVariantModel } from '../../products/models/product-variant.model';
import { StockLedgerService } from '../../inventory/services/stock-ledger.service';
import { StockBalanceRepository } from '../../inventory/repositories/stock-balance.repository';
import { PurchaseRequestRepository } from '../../purchasing/repositories/purchase-request.repository';
import { SupplierPriceListRepository } from '../../purchasing/repositories/supplier-price-list.repository';
import { SequenceCounterModel } from '../../inventory/models/sequence-counter.model';
import { withTransaction } from '../../../core/database/transaction';
import { BadRequestError, NotFoundError, ConflictError } from '../../../core/errors/app-error';

export interface CreateWorkCenterDTO {
  code: string;
  name: string;
  departmentId?: string;
  capacityPerHour: number;
  costPerHour: number;
  status?: WorkCenterStatus;
  notes?: string;
}

export interface UpdateWorkCenterDTO {
  name?: string;
  departmentId?: string;
  capacityPerHour?: number;
  costPerHour?: number;
  status?: WorkCenterStatus;
  notes?: string;
}

export interface BOMItemDTO {
  productVariantId: string;
  quantity: number;
  scrapFactorPercent?: number;
  unitCost?: number;
  notes?: string;
}

export interface BOMOperationDTO {
  workCenterId: string;
  operationName: string;
  sequence: number;
  setupTimeMinutes?: number;
  runTimeMinutesPerUnit: number;
}

export interface CreateBOMDTO {
  bomNumber?: string;
  productVariantId: string;
  name: string;
  version?: number;
  items: BOMItemDTO[];
  operations?: BOMOperationDTO[];
  notes?: string;
}

export interface CreateWorkOrderDTO {
  productVariantId: string;
  bomId?: string;
  warehouseId: string;
  salesOrderId?: string;
  plannedQuantity: number;
  scheduledStartDate: Date | string;
  scheduledEndDate: Date | string;
  notes?: string;
}

export interface CompleteWorkOrderDTO {
  actualProducedQuantity: number;
  scrapQuantity?: number;
  notes?: string;
}

export class ManufacturingService {
  constructor(
    private workCenterRepo = new WorkCenterRepository(),
    private bomRepo = new BillOfMaterialsRepository(),
    private workOrderRepo = new WorkOrderRepository(),
    private stockLedgerService = new StockLedgerService(),
    private stockBalanceRepo = new StockBalanceRepository(),
    private purchaseRequestRepo = new PurchaseRequestRepository(),
    private priceListRepo = new SupplierPriceListRepository()
  ) {}

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. WORK CENTERS
  // ─────────────────────────────────────────────────────────────────────────────

  async createWorkCenter(dto: CreateWorkCenterDTO, tenantId: string, userId: string): Promise<IWorkCenter> {
    const existing = await this.workCenterRepo.findByCode(dto.code);
    if (existing) {
      throw new ConflictError(`Work center with code '${dto.code}' already exists`);
    }

    return this.workCenterRepo.create({
      tenantId: new Types.ObjectId(tenantId),
      code: dto.code.toUpperCase().trim(),
      name: dto.name,
      departmentId: dto.departmentId ? new Types.ObjectId(dto.departmentId) : null,
      capacityPerHour: dto.capacityPerHour,
      costPerHour: dto.costPerHour,
      status: dto.status || 'active',
      notes: dto.notes,
      createdBy: new Types.ObjectId(userId),
      updatedBy: new Types.ObjectId(userId)
    });
  }

  async getWorkCenter(id: string): Promise<IWorkCenter> {
    const wc = await this.workCenterRepo.findById(id);
    if (!wc) throw new NotFoundError(`Work center '${id}' not found`);
    return wc;
  }

  async listWorkCenters(filter: WorkCenterFilter = {}, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const { workCenters, total } = await this.workCenterRepo.findAll(filter, skip, limit);
    return {
      workCenters,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  async updateWorkCenter(id: string, dto: UpdateWorkCenterDTO, userId: string): Promise<IWorkCenter> {
    await this.getWorkCenter(id);
    const updated = await this.workCenterRepo.update(id, {
      ...dto,
      departmentId: dto.departmentId ? new Types.ObjectId(dto.departmentId) : undefined,
      updatedBy: new Types.ObjectId(userId)
    });
    return updated!;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. BILL OF MATERIALS (BOM) & COST ROLLUP
  // ─────────────────────────────────────────────────────────────────────────────

  async createBOM(dto: CreateBOMDTO, tenantId: string, userId: string): Promise<IBillOfMaterials> {
    const targetVariant = await ProductVariantModel.findById(new Types.ObjectId(dto.productVariantId));
    if (!targetVariant) {
      throw new NotFoundError(`Product variant '${dto.productVariantId}' not found`);
    }

    const bomNumber = dto.bomNumber || `BOM-${targetVariant.sku}-V${dto.version || 1}`;

    let totalMaterialCost = 0;
    const items = [];

    for (const item of dto.items) {
      const compVariant = await ProductVariantModel.findById(new Types.ObjectId(item.productVariantId));
      if (!compVariant) {
        throw new NotFoundError(`Component variant '${item.productVariantId}' not found`);
      }

      const scrapFactor = item.scrapFactorPercent ?? 0;
      const effectiveUnitCost = item.unitCost ?? (compVariant as any).standardCost ?? 0;
      const componentTotalCost = item.quantity * (1 + scrapFactor / 100) * effectiveUnitCost;

      totalMaterialCost += componentTotalCost;

      items.push({
        productVariantId: new Types.ObjectId(item.productVariantId),
        quantity: item.quantity,
        scrapFactorPercent: scrapFactor,
        unitCost: effectiveUnitCost,
        notes: item.notes
      });
    }

    let totalLaborOverheadCost = 0;
    const operations = [];

    if (dto.operations && dto.operations.length > 0) {
      for (const op of dto.operations) {
        const wc = await this.workCenterRepo.findById(op.workCenterId);
        if (!wc) {
          throw new NotFoundError(`Work center '${op.workCenterId}' not found for operation '${op.operationName}'`);
        }

        const runHours = op.runTimeMinutesPerUnit / 60;
        const opCost = runHours * wc.costPerHour;
        totalLaborOverheadCost += opCost;

        operations.push({
          workCenterId: new Types.ObjectId(op.workCenterId),
          operationName: op.operationName,
          sequence: op.sequence,
          setupTimeMinutes: op.setupTimeMinutes ?? 0,
          runTimeMinutesPerUnit: op.runTimeMinutesPerUnit
        });
      }
    }

    const totalUnitCost = totalMaterialCost + totalLaborOverheadCost;

    const bom = await this.bomRepo.create({
      tenantId: new Types.ObjectId(tenantId),
      bomNumber: bomNumber.toUpperCase().trim(),
      productVariantId: new Types.ObjectId(dto.productVariantId),
      name: dto.name,
      version: dto.version ?? 1,
      isActive: true,
      items: items as any,
      operations: operations as any,
      totalMaterialCost,
      totalLaborOverheadCost,
      totalUnitCost,
      notes: dto.notes,
      createdBy: new Types.ObjectId(userId),
      updatedBy: new Types.ObjectId(userId)
    });

    return bom;
  }

  async getBOM(id: string): Promise<IBillOfMaterials> {
    const bom = await this.bomRepo.findById(id);
    if (!bom) throw new NotFoundError(`Bill of Materials '${id}' not found`);
    return bom;
  }

  async listBOMs(filter: BOMFilter = {}, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const { boms, total } = await this.bomRepo.findAll(filter, skip, limit);
    return {
      boms,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. WORK ORDERS (PRODUCTION EXECUTION)
  // ─────────────────────────────────────────────────────────────────────────────

  async createWorkOrder(dto: CreateWorkOrderDTO, tenantId: string, userId: string): Promise<IWorkOrder> {
    // 1. Resolve BOM
    let bomIdStr = dto.bomId;
    if (!bomIdStr) {
      const activeBom = await this.bomRepo.findActiveByVariant(dto.productVariantId);
      if (!activeBom) {
        throw new BadRequestError(`No active Bill of Materials found for product variant '${dto.productVariantId}'`);
      }
      bomIdStr = activeBom._id.toString();
    } else {
      await this.getBOM(bomIdStr);
    }

    const seq = await SequenceCounterModel.nextVal(tenantId, 'WO');
    const year = new Date().getFullYear();
    const orderNumber = `WO-${year}-${String(seq).padStart(6, '0')}`;

    const workOrder = await this.workOrderRepo.create({
      tenantId: new Types.ObjectId(tenantId),
      orderNumber,
      productVariantId: new Types.ObjectId(dto.productVariantId),
      bomId: new Types.ObjectId(bomIdStr),
      warehouseId: new Types.ObjectId(dto.warehouseId),
      salesOrderId: dto.salesOrderId ? new Types.ObjectId(dto.salesOrderId) : null,
      plannedQuantity: dto.plannedQuantity,
      actualProducedQuantity: 0,
      scrapQuantity: 0,
      status: 'planned',
      scheduledStartDate: new Date(dto.scheduledStartDate),
      scheduledEndDate: new Date(dto.scheduledEndDate),
      stockMovementIds: [],
      notes: dto.notes,
      createdBy: new Types.ObjectId(userId),
      updatedBy: new Types.ObjectId(userId)
    });

    return workOrder;
  }

  async startWorkOrder(id: string, userId: string): Promise<IWorkOrder> {
    const order = await this.workOrderRepo.findById(id);
    if (!order) throw new NotFoundError(`Work Order '${id}' not found`);

    if (order.status !== 'planned') {
      throw new BadRequestError(`Cannot start Work Order in status '${order.status}'. Must be 'planned'.`);
    }

    const updated = await this.workOrderRepo.update(id, {
      status: 'in_progress',
      actualStartDate: new Date(),
      updatedBy: new Types.ObjectId(userId)
    });

    return updated!;
  }

  async completeWorkOrder(
    id: string,
    dto: CompleteWorkOrderDTO,
    tenantId: string,
    userId: string
  ): Promise<IWorkOrder> {
    return withTransaction(async (session: ClientSession) => {
      const order = await this.workOrderRepo.findById(id, session);
      if (!order) throw new NotFoundError(`Work Order '${id}' not found`);

      if (!['planned', 'in_progress'].includes(order.status)) {
        throw new BadRequestError(
          `Cannot complete Work Order in status '${order.status}'. Must be 'planned' or 'in_progress'.`
        );
      }

      if (dto.actualProducedQuantity <= 0) {
        throw new BadRequestError('Actual produced quantity must be greater than zero');
      }

      const bomIdStr = ((order.bomId as any)?._id || order.bomId).toString();
      const bom = await this.bomRepo.findById(bomIdStr, session);
      if (!bom) throw new NotFoundError(`Bill of Materials '${bomIdStr}' not found`);

      const warehouseIdStr = ((order.warehouseId as any)?._id || order.warehouseId).toString();
      const targetVariantIdStr = ((order.productVariantId as any)?._id || order.productVariantId).toString();

      const scrapQty = dto.scrapQuantity ?? 0;
      const totalUnitsBatch = dto.actualProducedQuantity + scrapQty;

      const stockMovementIds: Types.ObjectId[] = [];
      let totalMaterialCost = 0;

      // 1. Consume Raw Materials through Stock Ledger (PRODUCTION_CONSUME)
      for (const item of bom.items) {
        const compVariantIdStr = ((item.productVariantId as any)?._id || item.productVariantId).toString();
        const requiredQty = item.quantity * (1 + item.scrapFactorPercent / 100) * totalUnitsBatch;

        // Verify available stock
        const balance = await this.stockBalanceRepo.findBalance(compVariantIdStr, warehouseIdStr);
        const availableStock = balance ? balance.availableQuantity : 0;

        if (availableStock < requiredQty) {
          throw new BadRequestError(
            `Insufficient raw material for variant '${compVariantIdStr}' in warehouse '${warehouseIdStr}'. Required: ${requiredQty}, Available: ${availableStock}`
          );
        }

        // Issue raw material
        const issueMovement = await this.stockLedgerService.issueStock(
          {
            variantId: compVariantIdStr,
            warehouseId: warehouseIdStr,
            quantity: requiredQty,
            movementType: 'PRODUCTION_CONSUME',
            referenceType: 'WO',
            referenceId: order.orderNumber,
            performedBy: userId,
            notes: `Consumed for Work Order ${order.orderNumber}`
          },
          tenantId,
          userId,
          session
        );

        stockMovementIds.push(issueMovement._id as Types.ObjectId);
        const actualItemCost = Math.abs(issueMovement.totalValue);
        totalMaterialCost += actualItemCost;
      }

      // 2. Compute Labor & Overhead Cost
      const totalLaborOverheadCost = bom.totalLaborOverheadCost * dto.actualProducedQuantity;
      const totalCost = totalMaterialCost + totalLaborOverheadCost;
      const unitCost = totalCost / dto.actualProducedQuantity;

      // 3. Receive Finished Goods into Stock Ledger (PRODUCTION_OUTPUT)
      const outputMovement = await this.stockLedgerService.receiveStock(
        {
          variantId: targetVariantIdStr,
          warehouseId: warehouseIdStr,
          quantity: dto.actualProducedQuantity,
          unitCost,
          movementType: 'PRODUCTION_OUTPUT',
          referenceType: 'WO',
          referenceId: order.orderNumber,
          performedBy: userId,
          notes: `Finished goods output from Work Order ${order.orderNumber}`
        },
        tenantId,
        userId,
        session
      );

      stockMovementIds.push(outputMovement._id as Types.ObjectId);

      // 4. Update Work Order Document
      const updated = await this.workOrderRepo.update(
        id,
        {
          status: 'completed',
          actualProducedQuantity: dto.actualProducedQuantity,
          scrapQuantity: scrapQty,
          actualCompletedDate: new Date(),
          actualStartDate: order.actualStartDate || new Date(),
          unitCost,
          totalMaterialCost,
          totalLaborOverheadCost,
          totalCost,
          stockMovementIds,
          notes: dto.notes || order.notes,
          updatedBy: new Types.ObjectId(userId)
        },
        session
      );

      return updated!;
    });
  }

  async cancelWorkOrder(id: string, userId: string): Promise<IWorkOrder> {
    const order = await this.workOrderRepo.findById(id);
    if (!order) throw new NotFoundError(`Work Order '${id}' not found`);

    if (order.status === 'completed') {
      throw new BadRequestError('Cannot cancel an already completed Work Order');
    }

    const updated = await this.workOrderRepo.update(id, {
      status: 'cancelled',
      updatedBy: new Types.ObjectId(userId)
    });
    return updated!;
  }

  async getWorkOrder(id: string): Promise<IWorkOrder> {
    const order = await this.workOrderRepo.findById(id);
    if (!order) throw new NotFoundError(`Work Order '${id}' not found`);
    return order;
  }

  async listWorkOrders(filter: WorkOrderFilter = {}, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const { orders, total } = await this.workOrderRepo.findAll(filter, skip, limit);
    return {
      orders,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. MRP-LITE (MATERIAL REQUIREMENTS PLANNING)
  // ─────────────────────────────────────────────────────────────────────────────

  async runMRPLite(tenantId: string, userId: string) {
    // 1. Gather all open planned Work Orders
    const { orders: plannedOrders } = await this.workOrderRepo.findAll({ status: 'planned' }, 0, 1000);

    // Accumulate gross component requirements: variantId -> requiredQty
    const grossRequirements = new Map<string, number>();

    for (const wo of plannedOrders) {
      const bomIdStr = ((wo.bomId as any)?._id || wo.bomId).toString();
      const bom = await this.bomRepo.findById(bomIdStr);
      if (!bom) continue;

      for (const item of bom.items) {
        const compVariantId = ((item.productVariantId as any)?._id || item.productVariantId).toString();
        const needed = item.quantity * (1 + item.scrapFactorPercent / 100) * wo.plannedQuantity;
        grossRequirements.set(compVariantId, (grossRequirements.get(compVariantId) || 0) + needed);
      }
    }

    const shortages: Array<{
      productVariantId: string;
      sku: string;
      name: string;
      grossRequired: number;
      availableStock: number;
      netShortage: number;
      suggestedPurchaseQty: number;
      estimatedUnitCost: number;
    }> = [];

    for (const [variantId, grossQty] of grossRequirements.entries()) {
      const variant = await ProductVariantModel.findById(new Types.ObjectId(variantId));
      if (!variant) continue;

      // Check current available stock across warehouses
      const { data: balances } = await this.stockBalanceRepo.listBalances({ variantId }, 1, 1000);
      const totalAvailable = balances.reduce((sum: number, b: any) => sum + b.availableQuantity, 0);

      if (totalAvailable < grossQty) {
        const netShortage = grossQty - totalAvailable;

        // Check best supplier price agreement
        const bestPrice = await this.priceListRepo.findBestPriceForVariant(variantId, netShortage);
        const estimatedUnitCost = bestPrice ? bestPrice.unitPrice : ((variant as any).standardCost || 0);

        shortages.push({
          productVariantId: variantId,
          sku: variant.sku,
          name: variant.name,
          grossRequired: grossQty,
          availableStock: totalAvailable,
          netShortage,
          suggestedPurchaseQty: Math.ceil(netShortage),
          estimatedUnitCost
        });
      }
    }

    return {
      plannedWorkOrdersAnalyzed: plannedOrders.length,
      shortagesCount: shortages.length,
      shortages
    };
  }
}

