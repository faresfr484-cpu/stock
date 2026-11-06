import { ClientSession, Types } from 'mongoose';
import { WarehouseRepository } from '../repositories/warehouse.repository';
import { WarehouseLocationRepository } from '../repositories/warehouse-location.repository';
import { StockTransferRepository } from '../repositories/stock-transfer.repository';
import { IWarehouse } from '../models/warehouse.model';
import { IWarehouseLocation, LocationType } from '../models/warehouse-location.model';
import { IStockTransfer, TransferStatus } from '../models/stock-transfer.model';
import { SequenceCounterModel } from '../../inventory/models/sequence-counter.model';
import { BadRequestError, NotFoundError, ConflictError } from '../../../core/errors/app-error';
import { withTransaction } from '../../../core/database/transaction';

// Lazy import to avoid potential circular dependency
let _stockLedgerService: any = null;
async function getStockLedgerService() {
  if (!_stockLedgerService) {
    const mod = await import('../../inventory/services/stock-ledger.service');
    _stockLedgerService = new mod.StockLedgerService();
  }
  return _stockLedgerService;
}

// ─── DTOs ────────────────────────────────────────────────────────────────────

export interface CreateWarehouseDTO {
  name: string;
  code: string;
  address?: string;
  departmentId?: string | null;
  capacitySqFt?: number;
  managerUserId?: string | null;
  isActive?: boolean;
}

export interface UpdateWarehouseDTO {
  name?: string;
  address?: string;
  departmentId?: string | null;
  capacitySqFt?: number;
  managerUserId?: string | null;
  isActive?: boolean;
}

export interface ListWarehousesFilter {
  search?: string;
  isActive?: boolean;
  departmentId?: string;
}

export interface CreateLocationDTO {
  code: string;
  zone?: string;
  aisle?: string;
  rack?: string;
  bin?: string;
  type?: LocationType;
  maxVolume?: number;
  maxWeight?: number;
  isActive?: boolean;
}

export interface UpdateLocationDTO {
  zone?: string;
  aisle?: string;
  rack?: string;
  bin?: string;
  type?: LocationType;
  maxVolume?: number;
  maxWeight?: number;
  isActive?: boolean;
}

export interface ListLocationsFilter {
  type?: LocationType;
  isActive?: boolean;
}

export interface CreateTransferDTO {
  sourceWarehouseId: string;
  targetWarehouseId: string;
  notes?: string;
  items: Array<{
    productVariantId: string;
    requestedQty: number;
    sourceLocationId?: string;
    targetLocationId?: string;
    batchId?: string;
    serialNumbers?: string[];
  }>;
}

export interface ReceivedItemDTO {
  variantId: string;
  receivedQty: number;
  targetLocationId?: string;
}

// ─── Service ─────────────────────────────────────────────────────────────────

export class WarehouseService {
  constructor(
    private warehouseRepo: WarehouseRepository = new WarehouseRepository(),
    private locationRepo: WarehouseLocationRepository = new WarehouseLocationRepository(),
    private transferRepo: StockTransferRepository = new StockTransferRepository()
  ) {}

  // ── Warehouse CRUD ──────────────────────────────────────────────────────────

  async createWarehouse(dto: CreateWarehouseDTO, tenantId: string, userId: string): Promise<IWarehouse> {
    const existing = await this.warehouseRepo.findByCode(dto.code);
    if (existing) {
      throw new ConflictError(`Warehouse with code '${dto.code.toUpperCase()}' already exists`);
    }

    const data: Partial<IWarehouse> = {
      tenantId: new Types.ObjectId(tenantId),
      name: dto.name,
      code: dto.code.toUpperCase().trim(),
      address: dto.address,
      departmentId: dto.departmentId ? new Types.ObjectId(dto.departmentId) : null,
      capacitySqFt: dto.capacitySqFt,
      managerUserId: dto.managerUserId ? new Types.ObjectId(dto.managerUserId) : null,
      isActive: dto.isActive ?? true,
      createdBy: new Types.ObjectId(userId),
      updatedBy: new Types.ObjectId(userId)
    };

    return this.warehouseRepo.create(data);
  }

  async listWarehouses(
    filters: ListWarehousesFilter,
    page: number = 1,
    limit: number = 20
  ): Promise<{ warehouses: IWarehouse[]; total: number; page: number; limit: number; totalPages: number }> {
    const skip = (page - 1) * limit;
    const { warehouses, total } = await this.warehouseRepo.findAll(
      {
        search: filters.search,
        isActive: filters.isActive,
        departmentId: filters.departmentId,
        isDeleted: false
      },
      skip,
      limit
    );

    return {
      warehouses,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  async getWarehouse(id: string): Promise<IWarehouse> {
    const warehouse = await this.warehouseRepo.findById(id);
    if (!warehouse) {
      throw new NotFoundError(`Warehouse '${id}' not found`);
    }
    return warehouse;
  }

  async updateWarehouse(id: string, dto: UpdateWarehouseDTO, userId: string): Promise<IWarehouse> {
    const warehouse = await this.warehouseRepo.findById(id);
    if (!warehouse) {
      throw new NotFoundError(`Warehouse '${id}' not found`);
    }

    const updateData: Partial<IWarehouse> = {
      ...dto,
      departmentId: dto.departmentId !== undefined
        ? (dto.departmentId ? new Types.ObjectId(dto.departmentId) : null)
        : warehouse.departmentId,
      managerUserId: dto.managerUserId !== undefined
        ? (dto.managerUserId ? new Types.ObjectId(dto.managerUserId) : null)
        : warehouse.managerUserId,
      updatedBy: new Types.ObjectId(userId)
    };

    const updated = await this.warehouseRepo.update(id, updateData);
    if (!updated) {
      throw new NotFoundError(`Warehouse '${id}' not found`);
    }
    return updated;
  }

  async softDeleteWarehouse(id: string, userId: string): Promise<IWarehouse> {
    const warehouse = await this.warehouseRepo.findById(id);
    if (!warehouse) {
      throw new NotFoundError(`Warehouse '${id}' not found`);
    }

    await this.warehouseRepo.update(id, { updatedBy: new Types.ObjectId(userId) });
    const deleted = await this.warehouseRepo.softDelete(id);
    if (!deleted) {
      throw new NotFoundError(`Warehouse '${id}' not found`);
    }
    return deleted;
  }

  // ── Location CRUD ───────────────────────────────────────────────────────────

  async createLocation(warehouseId: string, dto: CreateLocationDTO, userId: string): Promise<IWarehouseLocation> {
    // Ensure the warehouse exists
    const warehouse = await this.warehouseRepo.findById(warehouseId);
    if (!warehouse) {
      throw new NotFoundError(`Warehouse '${warehouseId}' not found`);
    }

    // Check code uniqueness within warehouse
    const existing = await this.locationRepo.findByCode(warehouseId, dto.code);
    if (existing) {
      throw new ConflictError(`Location with code '${dto.code.toUpperCase()}' already exists in this warehouse`);
    }

    const data: Partial<IWarehouseLocation> = {
      tenantId: warehouse.tenantId,
      warehouseId: new Types.ObjectId(warehouseId),
      code: dto.code.toUpperCase().trim(),
      zone: dto.zone,
      aisle: dto.aisle,
      rack: dto.rack,
      bin: dto.bin,
      type: dto.type ?? 'standard',
      maxVolume: dto.maxVolume,
      maxWeight: dto.maxWeight,
      isActive: dto.isActive ?? true,
      createdBy: new Types.ObjectId(userId),
      updatedBy: new Types.ObjectId(userId)
    };

    return this.locationRepo.create(data);
  }

  async listLocations(
    warehouseId: string,
    filters: ListLocationsFilter,
    page: number = 1,
    limit: number = 50
  ): Promise<{ locations: IWarehouseLocation[]; total: number; page: number; limit: number; totalPages: number }> {
    const skip = (page - 1) * limit;
    const { locations, total } = await this.locationRepo.findAll(
      {
        warehouseId,
        type: filters.type,
        isActive: filters.isActive,
        isDeleted: false
      },
      skip,
      limit
    );

    return {
      locations,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  async getLocation(id: string): Promise<IWarehouseLocation> {
    const location = await this.locationRepo.findById(id);
    if (!location) {
      throw new NotFoundError(`Warehouse location '${id}' not found`);
    }
    return location;
  }

  async updateLocation(id: string, dto: UpdateLocationDTO, userId: string): Promise<IWarehouseLocation> {
    const location = await this.locationRepo.findById(id);
    if (!location) {
      throw new NotFoundError(`Warehouse location '${id}' not found`);
    }

    const updateData: Partial<IWarehouseLocation> = {
      ...dto,
      updatedBy: new Types.ObjectId(userId)
    };

    const updated = await this.locationRepo.update(id, updateData);
    if (!updated) {
      throw new NotFoundError(`Warehouse location '${id}' not found`);
    }
    return updated;
  }

  async softDeleteLocation(id: string, userId: string): Promise<IWarehouseLocation> {
    const location = await this.locationRepo.findById(id);
    if (!location) {
      throw new NotFoundError(`Warehouse location '${id}' not found`);
    }

    await this.locationRepo.update(id, { updatedBy: new Types.ObjectId(userId) });
    const deleted = await this.locationRepo.softDelete(id);
    if (!deleted) {
      throw new NotFoundError(`Warehouse location '${id}' not found`);
    }
    return deleted;
  }

  // ── Transfer Workflow ───────────────────────────────────────────────────────

  async createTransfer(dto: CreateTransferDTO, tenantId: string, userId: string): Promise<IStockTransfer> {
    // Validate source and target are different
    if (dto.sourceWarehouseId === dto.targetWarehouseId) {
      throw new BadRequestError('Source and target warehouses must be different');
    }

    // Validate both warehouses exist
    const [sourceWarehouse, targetWarehouse] = await Promise.all([
      this.warehouseRepo.findById(dto.sourceWarehouseId),
      this.warehouseRepo.findById(dto.targetWarehouseId)
    ]);

    if (!sourceWarehouse) {
      throw new NotFoundError(`Source warehouse '${dto.sourceWarehouseId}' not found`);
    }
    if (!targetWarehouse) {
      throw new NotFoundError(`Target warehouse '${dto.targetWarehouseId}' not found`);
    }
    if (!sourceWarehouse.isActive) {
      throw new BadRequestError('Source warehouse is not active');
    }
    if (!targetWarehouse.isActive) {
      throw new BadRequestError('Target warehouse is not active');
    }

    // Generate transfer number
    const seq = await SequenceCounterModel.nextVal(tenantId, 'TRF');
    const year = new Date().getFullYear();
    const transferNumber = `TRF-${year}-${String(seq).padStart(6, '0')}`;

    const transferItems = dto.items.map(item => ({
      productVariantId: new Types.ObjectId(item.productVariantId),
      requestedQty: item.requestedQty,
      shippedQty: 0,
      receivedQty: 0,
      sourceLocationId: item.sourceLocationId ? new Types.ObjectId(item.sourceLocationId) : undefined,
      targetLocationId: item.targetLocationId ? new Types.ObjectId(item.targetLocationId) : undefined,
      batchId: item.batchId ? new Types.ObjectId(item.batchId) : undefined,
      serialNumbers: item.serialNumbers ?? []
    }));

    const data: Partial<IStockTransfer> = {
      tenantId: new Types.ObjectId(tenantId),
      transferNumber,
      sourceWarehouseId: new Types.ObjectId(dto.sourceWarehouseId),
      targetWarehouseId: new Types.ObjectId(dto.targetWarehouseId),
      status: 'draft',
      items: transferItems as any,
      notes: dto.notes,
      createdBy: new Types.ObjectId(userId),
      updatedBy: new Types.ObjectId(userId)
    };

    return this.transferRepo.create(data);
  }

  async dispatchTransfer(transferId: string, userId: string): Promise<IStockTransfer> {
    return withTransaction(async (session: ClientSession) => {
      const transfer = await this.transferRepo.findById(transferId, session);
      if (!transfer) {
        throw new NotFoundError(`Transfer '${transferId}' not found`);
      }
      if (transfer.status !== 'draft') {
        throw new BadRequestError(`Transfer must be in 'draft' status to dispatch. Current status: '${transfer.status}'`);
      }

      const stockLedgerService = await getStockLedgerService();
      const sourceWhIdStr = ((transfer.sourceWarehouseId as any)?._id || transfer.sourceWarehouseId).toString();

      // Issue stock from source warehouse for each item
      for (const item of transfer.items) {
        const variantIdStr = ((item.productVariantId as any)?._id || item.productVariantId).toString();
        const srcLocIdStr = item.sourceLocationId ? ((item.sourceLocationId as any)?._id || item.sourceLocationId).toString() : undefined;
        const batchIdStr = item.batchId ? ((item.batchId as any)?._id || item.batchId).toString() : undefined;

        await stockLedgerService.issueStock(
          {
            productVariantId: variantIdStr,
            warehouseId: sourceWhIdStr,
            locationId: srcLocIdStr,
            batchId: batchIdStr,
            quantity: item.requestedQty,
            referenceType: 'TRANSFER',
            referenceId: transfer.transferNumber,
            performedBy: userId,
            notes: `Transfer dispatch: ${transfer.transferNumber}`
          },
          transfer.tenantId.toString(),
          userId,
          session
        );
        // Update shippedQty = requestedQty
        item.shippedQty = item.requestedQty;
      }

      const updated = await this.transferRepo.update(
        transferId,
        {
          status: 'in_transit' as TransferStatus,
          items: transfer.items,
          dispatchedAt: new Date(),
          dispatchedBy: new Types.ObjectId(userId),
          updatedBy: new Types.ObjectId(userId)
        },
        session
      );

      if (!updated) {
        throw new NotFoundError(`Transfer '${transferId}' not found`);
      }
      return updated;
    });
  }

  async receiveTransfer(
    transferId: string,
    receivedItems: ReceivedItemDTO[],
    userId: string
  ): Promise<IStockTransfer> {
    return withTransaction(async (session: ClientSession) => {
      const transfer = await this.transferRepo.findById(transferId, session);
      if (!transfer) {
        throw new NotFoundError(`Transfer '${transferId}' not found`);
      }
      if (!['in_transit', 'partially_received'].includes(transfer.status)) {
        throw new BadRequestError(
          `Transfer must be in 'in_transit' or 'partially_received' status to receive. Current status: '${transfer.status}'`
        );
      }

      const stockLedgerService = await getStockLedgerService();
      const targetWhIdStr = ((transfer.targetWarehouseId as any)?._id || transfer.targetWarehouseId).toString();

      // Build a lookup map for received items by variantId
      const receivedMap = new Map<string, ReceivedItemDTO>(
        receivedItems.map(ri => [ri.variantId, ri])
      );

      // Process each received item
      for (const item of transfer.items) {
        const variantIdStr = ((item.productVariantId as any)?._id || item.productVariantId).toString();
        const receivedItem = receivedMap.get(variantIdStr);
        if (!receivedItem || receivedItem.receivedQty <= 0) continue;

        const locationId = receivedItem.targetLocationId ?? (item.targetLocationId ? ((item.targetLocationId as any)?._id || item.targetLocationId).toString() : undefined);
        const batchIdStr = item.batchId ? ((item.batchId as any)?._id || item.batchId).toString() : undefined;

        await stockLedgerService.receiveStock(
          {
            productVariantId: variantIdStr,
            warehouseId: targetWhIdStr,
            locationId,
            batchId: batchIdStr,
            quantity: receivedItem.receivedQty,
            unitCost: 0,
            referenceType: 'TRANSFER',
            referenceId: transfer.transferNumber,
            performedBy: userId,
            notes: `Transfer receive: ${transfer.transferNumber}`
          },
          transfer.tenantId.toString(),
          userId,
          session
        );

        item.receivedQty = (item.receivedQty ?? 0) + receivedItem.receivedQty;
        if (locationId) {
          item.targetLocationId = new Types.ObjectId(locationId);
        }
      }

      // Determine new status
      const allFullyReceived = transfer.items.every(
        item => item.receivedQty >= item.shippedQty
      );
      const newStatus: TransferStatus = allFullyReceived ? 'received' : 'partially_received';

      const updated = await this.transferRepo.update(
        transferId,
        {
          status: newStatus,
          items: transfer.items,
          receivedAt: allFullyReceived ? new Date() : undefined,
          receivedBy: new Types.ObjectId(userId),
          updatedBy: new Types.ObjectId(userId)
        },
        session
      );

      if (!updated) {
        throw new NotFoundError(`Transfer '${transferId}' not found`);
      }
      return updated;
    });
  }

  async getTransfer(id: string): Promise<IStockTransfer> {
    const transfer = await this.transferRepo.findById(id);
    if (!transfer) {
      throw new NotFoundError(`Transfer '${id}' not found`);
    }
    return transfer;
  }

  async listTransfers(
    filters: { status?: TransferStatus; sourceWarehouseId?: string; targetWarehouseId?: string },
    page: number = 1,
    limit: number = 20
  ): Promise<{ transfers: IStockTransfer[]; total: number; page: number; limit: number; totalPages: number }> {
    const skip = (page - 1) * limit;
    const { transfers, total } = await this.transferRepo.findAll(filters, skip, limit);

    return {
      transfers,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  async cancelTransfer(id: string, userId: string): Promise<IStockTransfer> {
    const transfer = await this.transferRepo.findById(id);
    if (!transfer) {
      throw new NotFoundError(`Transfer '${id}' not found`);
    }
    if (transfer.status !== 'draft') {
      throw new BadRequestError(`Only 'draft' transfers can be cancelled. Current status: '${transfer.status}'`);
    }

    const updated = await this.transferRepo.update(id, {
      status: 'cancelled' as TransferStatus,
      updatedBy: new Types.ObjectId(userId)
    });

    if (!updated) {
      throw new NotFoundError(`Transfer '${id}' not found`);
    }
    return updated;
  }
}
