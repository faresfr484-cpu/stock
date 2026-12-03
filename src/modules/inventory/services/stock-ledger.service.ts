import { ClientSession, Types } from 'mongoose';
import { withTransaction } from '../../../core/database/transaction';
import { getTenantId, getTenantContext } from '../../../core/tenant/tenant-context';
import { StockMovementRepository } from '../repositories/stock-movement.repository';
import { StockBalanceRepository } from '../repositories/stock-balance.repository';
import { CostLayerRepository } from '../repositories/cost-layer.repository';
import { SerialNumberRepository } from '../repositories/serial-number.repository';
import { SequenceCounterModel } from '../models/sequence-counter.model';
import { StockMovementModel, IStockMovement, MovementReferenceType, StockMovementType } from '../models/stock-movement.model';
import { StockBalanceModel } from '../models/stock-balance.model';
import { BadRequestError } from '../../../core/errors/app-error';

export interface ReceiveStockDto {
  variantId?: string;
  productVariantId?: string;
  warehouseId: string;
  locationId?: string;
  batchId?: string;
  serialNumbers?: string[];
  quantity: number;
  unitCost?: number;
  movementType?: StockMovementType;
  referenceType: MovementReferenceType;
  referenceId?: string;
  notes?: string;
  idempotencyKey?: string;
  performedBy?: string;
}

export interface IssueStockDto {
  variantId?: string;
  productVariantId?: string;
  warehouseId: string;
  locationId?: string;
  batchId?: string;
  serialNumbers?: string[];
  quantity: number;
  movementType?: StockMovementType;
  referenceType: MovementReferenceType;
  referenceId?: string;
  notes?: string;
  idempotencyKey?: string;
  performedBy?: string;
}

export interface AdjustStockDto {
  variantId?: string;
  productVariantId?: string;
  warehouseId: string;
  locationId?: string;
  batchId?: string;
  adjustedQuantity: number; // positive = increase, negative = decrease
  unitCost?: number;
  reason: string;
  idempotencyKey?: string;
  performedBy?: string;
}

export class StockLedgerService {
  private movementRepo = new StockMovementRepository();
  private balanceRepo = new StockBalanceRepository();
  private costLayerRepo = new CostLayerRepository();
  private serialRepo = new SerialNumberRepository();

  // ──────────────────────────────────────────────────────────────
  // Sequence helpers
  // ──────────────────────────────────────────────────────────────

  async generateMovementNumber(tenantId: string): Promise<string> {
    const seq = await SequenceCounterModel.nextVal(tenantId, 'MOV');
    const year = new Date().getFullYear();
    return `MOV-${year}-${seq.toString().padStart(6, '0')}`;
  }

  async generateTransferNumber(tenantId: string): Promise<string> {
    const seq = await SequenceCounterModel.nextVal(tenantId, 'TRF');
    const year = new Date().getFullYear();
    return `TRF-${year}-${seq.toString().padStart(6, '0')}`;
  }

  // ──────────────────────────────────────────────────────────────
  // RECEIVE STOCK
  // ──────────────────────────────────────────────────────────────

  async receiveStock(
    dto: ReceiveStockDto,
    tenantId?: string,
    userId?: string,
    existingSession?: ClientSession
  ): Promise<IStockMovement> {
    const effectiveTenantId = tenantId || getTenantId();
    const effectiveUserId = userId || dto.performedBy || getTenantContext()?.userId || 'SYSTEM';
    const effectiveVariantId = dto.variantId || dto.productVariantId;
    if (!effectiveVariantId) {
      throw new BadRequestError('Variant ID is required for stock receipt');
    }
    const unitCost = dto.unitCost ?? 0;

    // Idempotency check
    if (dto.idempotencyKey) {
      const existing = await this.movementRepo.findByIdempotencyKey(effectiveTenantId, dto.idempotencyKey);
      if (existing) return existing;
    }

    const execute = async (session: ClientSession): Promise<IStockMovement> => {
      const movementNumber = await this.generateMovementNumber(effectiveTenantId);

      // Upsert balance record
      const balance = await this.balanceRepo.upsertBalance(
        effectiveVariantId,
        dto.warehouseId,
        dto.locationId,
        dto.batchId,
        session
      );

      // Increase on-hand and available quantities with WA cost update
      const updatedBalance = await this.balanceRepo.atomicIncrease(
        balance._id.toString(),
        dto.quantity,
        unitCost,
        session
      );

      // Create the stock movement
      const movement = await this.movementRepo.create(
        {
          movementNumber,
          type: dto.movementType || 'RECEIPT',
          referenceType: dto.referenceType,
          referenceId: dto.referenceId,
          productVariantId: new Types.ObjectId(effectiveVariantId),
          warehouseId: new Types.ObjectId(dto.warehouseId),
          locationId: dto.locationId ? new Types.ObjectId(dto.locationId) : null,
          batchId: dto.batchId ? new Types.ObjectId(dto.batchId) : null,
          quantity: dto.quantity,
          unitCost: unitCost,
          totalValue: dto.quantity * unitCost,
          balanceAfter: updatedBalance.onHandQuantity,
          serialNumbers: dto.serialNumbers ?? [],
          performedBy: new Types.ObjectId(effectiveUserId),
          idempotencyKey: dto.idempotencyKey,
          notes: dto.notes
        },
        session
      );

      // Create FIFO cost layer
      await this.costLayerRepo.createLayer(
        {
          productVariantId: new Types.ObjectId(effectiveVariantId),
          warehouseId: new Types.ObjectId(dto.warehouseId),
          movementId: movement._id as Types.ObjectId,
          initialQuantity: dto.quantity,
          remainingQuantity: dto.quantity,
          unitCost: unitCost,
          receivedAt: new Date(),
          isExhausted: false
        },
        session
      );

      // Register serial numbers
      if (dto.serialNumbers && dto.serialNumbers.length > 0) {
        for (const sn of dto.serialNumbers) {
          await this.serialRepo.create(
            {
              serialNumber: sn,
              productVariantId: new Types.ObjectId(effectiveVariantId),
              status: 'in_stock',
              warehouseId: dto.warehouseId ? new Types.ObjectId(dto.warehouseId) : null,
              locationId: dto.locationId ? new Types.ObjectId(dto.locationId) : null,
              currentMovementId: movement._id as Types.ObjectId
            },
            session
          );
        }
      }

      return movement;
    };

    if (existingSession) {
      return execute(existingSession);
    }
    return withTransaction(execute);
  }

  // ──────────────────────────────────────────────────────────────
  // ISSUE STOCK
  // ──────────────────────────────────────────────────────────────

  async issueStock(
    dto: IssueStockDto,
    tenantId?: string,
    userId?: string,
    existingSession?: ClientSession
  ): Promise<IStockMovement> {
    const effectiveTenantId = tenantId || getTenantId();
    const effectiveUserId = userId || dto.performedBy || getTenantContext()?.userId || 'SYSTEM';
    const effectiveVariantId = dto.variantId || dto.productVariantId;
    if (!effectiveVariantId) {
      throw new BadRequestError('Variant ID is required for stock issue');
    }

    // Idempotency check
    if (dto.idempotencyKey) {
      const existing = await this.movementRepo.findByIdempotencyKey(effectiveTenantId, dto.idempotencyKey);
      if (existing) return existing;
    }

    const execute = async (session: ClientSession): Promise<IStockMovement> => {
      const movementNumber = await this.generateMovementNumber(effectiveTenantId);

      // Find existing balance
      const balance = await this.balanceRepo.findBalance(
        effectiveVariantId,
        dto.warehouseId,
        dto.locationId,
        dto.batchId
      );

      if (!balance) {
        throw new BadRequestError('No stock balance found for the specified variant and warehouse');
      }

      // Atomically decrease on-hand and available (throws if insufficient)
      const updatedBalance = await this.balanceRepo.atomicDecreaseAvailable(
        balance._id.toString(),
        dto.quantity,
        session
      );

      // Deplete FIFO cost layers and compute issue cost
      let issueCost = updatedBalance.unitCost; // fallback to WA cost
      let remainingToDeplete = dto.quantity;
      const layers = await this.costLayerRepo.getActiveLayers(effectiveVariantId, dto.warehouseId, session);

      let totalCostValue = 0;
      for (const layer of layers) {
        if (remainingToDeplete <= 0) break;

        const depleteQty = Math.min(remainingToDeplete, layer.remainingQuantity);
        totalCostValue += depleteQty * layer.unitCost;
        remainingToDeplete -= depleteQty;

        await this.costLayerRepo.depleteLayer(layer._id.toString(), depleteQty, session);
      }

      if (dto.quantity > 0) {
        issueCost = totalCostValue / dto.quantity;
      }

      // Create the stock movement
      const movement = await this.movementRepo.create(
        {
          movementNumber,
          type: dto.movementType || 'ISSUE',
          referenceType: dto.referenceType,
          referenceId: dto.referenceId,
          productVariantId: new Types.ObjectId(effectiveVariantId),
          warehouseId: new Types.ObjectId(dto.warehouseId),
          locationId: dto.locationId ? new Types.ObjectId(dto.locationId) : null,
          batchId: dto.batchId ? new Types.ObjectId(dto.batchId) : null,
          quantity: -dto.quantity,
          unitCost: issueCost,
          totalValue: -(dto.quantity * issueCost),
          balanceAfter: updatedBalance.onHandQuantity,
          serialNumbers: dto.serialNumbers ?? [],
          performedBy: new Types.ObjectId(effectiveUserId),
          idempotencyKey: dto.idempotencyKey,
          notes: dto.notes
        },
        session
      );

      // Update serial numbers to issued
      if (dto.serialNumbers && dto.serialNumbers.length > 0) {
        for (const sn of dto.serialNumbers) {
          await this.serialRepo.updateStatus(
            sn,
            'issued',
            null,
            null,
            movement._id.toString(),
            session
          );
        }
      }

      return movement;
    };

    if (existingSession) {
      return execute(existingSession);
    }
    return withTransaction(execute);
  }

  // ──────────────────────────────────────────────────────────────
  // ADJUST STOCK
  // ──────────────────────────────────────────────────────────────

  async adjustStock(
    dto: AdjustStockDto,
    tenantId?: string,
    userId?: string,
    existingSession?: ClientSession
  ): Promise<IStockMovement> {
    const effectiveTenantId = tenantId || getTenantId();
    const effectiveUserId = userId || dto.performedBy || getTenantContext()?.userId || 'SYSTEM';
    const effectiveVariantId = dto.variantId || dto.productVariantId;
    if (!effectiveVariantId) {
      throw new BadRequestError('Variant ID is required for stock adjustment');
    }

    const execute = async (session: ClientSession): Promise<IStockMovement> => {
      const movementNumber = await this.generateMovementNumber(effectiveTenantId);

      if (dto.adjustedQuantity === 0) {
        throw new BadRequestError('Adjusted quantity cannot be zero');
      }

      if (dto.adjustedQuantity > 0) {
        // ADJUSTMENT_INCREASE — treat like a receipt
        const balance = await this.balanceRepo.upsertBalance(
          effectiveVariantId,
          dto.warehouseId,
          dto.locationId,
          dto.batchId,
          session
        );

        const unitCost = dto.unitCost ?? 0;
        const updatedBalance = await this.balanceRepo.atomicIncrease(
          balance._id.toString(),
          dto.adjustedQuantity,
          unitCost,
          session
        );

        return this.movementRepo.create(
          {
            movementNumber,
            type: 'ADJUSTMENT_INCREASE',
            referenceType: 'ADJUSTMENT',
            productVariantId: new Types.ObjectId(effectiveVariantId),
            warehouseId: new Types.ObjectId(dto.warehouseId),
            locationId: dto.locationId ? new Types.ObjectId(dto.locationId) : null,
            batchId: dto.batchId ? new Types.ObjectId(dto.batchId) : null,
            quantity: dto.adjustedQuantity,
            unitCost,
            totalValue: dto.adjustedQuantity * unitCost,
            balanceAfter: updatedBalance.onHandQuantity,
            serialNumbers: [],
            performedBy: new Types.ObjectId(effectiveUserId),
            idempotencyKey: dto.idempotencyKey,
            notes: dto.reason
          },
          session
        );
      } else {
        // ADJUSTMENT_DECREASE
        const absQty = Math.abs(dto.adjustedQuantity);

        const balance = await this.balanceRepo.findBalance(
          effectiveVariantId,
          dto.warehouseId,
          dto.locationId,
          dto.batchId
        );

        if (!balance) {
          throw new BadRequestError('No stock balance found for the specified variant and warehouse');
        }

        const updatedBalance = await this.balanceRepo.atomicDecreaseAvailable(
          balance._id.toString(),
          absQty,
          session
        );

        const unitCost = dto.unitCost ?? updatedBalance.unitCost;

        return this.movementRepo.create(
          {
            movementNumber,
            type: 'ADJUSTMENT_DECREASE',
            referenceType: 'ADJUSTMENT',
            productVariantId: new Types.ObjectId(effectiveVariantId),
            warehouseId: new Types.ObjectId(dto.warehouseId),
            locationId: dto.locationId ? new Types.ObjectId(dto.locationId) : null,
            batchId: dto.batchId ? new Types.ObjectId(dto.batchId) : null,
            quantity: dto.adjustedQuantity, // negative
            unitCost,
            totalValue: dto.adjustedQuantity * unitCost,
            balanceAfter: updatedBalance.onHandQuantity,
            serialNumbers: [],
            performedBy: new Types.ObjectId(effectiveUserId),
            idempotencyKey: dto.idempotencyKey,
            notes: dto.reason
          },
          session
        );
      }
    };

    if (existingSession) {
      return execute(existingSession);
    }
    return withTransaction(execute);
  }

  // ──────────────────────────────────────────────────────────────
  // RESERVE / RELEASE
  // ──────────────────────────────────────────────────────────────

  async reserveStock(
    variantId: string,
    warehouseId: string,
    qty: number,
    tenantId: string,
    session?: ClientSession
  ): Promise<void> {
    const balance = await this.balanceRepo.findBalance(variantId, warehouseId);
    if (!balance) {
      throw new BadRequestError('No stock balance found for the specified variant and warehouse');
    }
    await this.balanceRepo.reserve(balance._id.toString(), qty, session);
  }

  async releaseReservation(
    variantId: string,
    warehouseId: string,
    qty: number,
    tenantId: string,
    session?: ClientSession
  ): Promise<void> {
    const balance = await this.balanceRepo.findBalance(variantId, warehouseId);
    if (!balance) {
      throw new BadRequestError('No stock balance found for the specified variant and warehouse');
    }
    await this.balanceRepo.releaseReserve(balance._id.toString(), qty, session);
  }

  // ──────────────────────────────────────────────────────────────
  // QUERIES
  // ──────────────────────────────────────────────────────────────

  async getStockCard(
    variantId: string,
    warehouseId?: string,
    dateFrom?: Date,
    dateTo?: Date,
    page: number = 1,
    limit: number = 50
  ) {
    return this.movementRepo.getStockCard(variantId, warehouseId, dateFrom, dateTo, page, limit);
  }

  async getCurrentBalance(
    variantId: string,
    warehouseId: string,
    locationId?: string | null,
    batchId?: string | null
  ) {
    return this.balanceRepo.findBalance(variantId, warehouseId, locationId, batchId);
  }

  async listBalances(
    filters: { warehouseId?: string; variantId?: string },
    page: number = 1,
    limit: number = 20
  ) {
    return this.balanceRepo.listBalances(filters, page, limit);
  }

  // ──────────────────────────────────────────────────────────────
  // RECONCILE
  // ──────────────────────────────────────────────────────────────

  async reconcileBalances(tenantId: string): Promise<
    Array<{
      variantId: string;
      warehouseId: string;
      expected: number;
      actual: number;
      drift: number;
    }>
  > {
    const tenantObjId = new Types.ObjectId(tenantId);

    // Aggregate all movements per variant + warehouse to get expected on-hand
    const movementSums = await StockMovementModel.aggregate(
      [
        { $match: { tenantId: tenantObjId } },
        {
          $group: {
            _id: {
              productVariantId: '$productVariantId',
              warehouseId: '$warehouseId'
            },
            expectedOnHand: { $sum: '$quantity' }
          }
        }
      ],
      { bypassTenantContext: true } as any
    );

    const drifts: Array<{
      variantId: string;
      warehouseId: string;
      expected: number;
      actual: number;
      drift: number;
    }> = [];

    for (const entry of movementSums) {
      const variantId = entry._id.productVariantId.toString();
      const warehouseId = entry._id.warehouseId.toString();
      const expected: number = entry.expectedOnHand;

      // Sum the actual balance for this dimension (may have location/batch sub-records)
      const balanceAgg = await StockBalanceModel.aggregate(
        [
          {
            $match: {
              tenantId: tenantObjId,
              productVariantId: entry._id.productVariantId,
              warehouseId: entry._id.warehouseId
            }
          },
          {
            $group: {
              _id: null,
              actualOnHand: { $sum: '$onHandQuantity' }
            }
          }
        ],
        { bypassTenantContext: true } as any
      );

      const actual: number = balanceAgg[0]?.actualOnHand ?? 0;
      const drift = actual - expected;

      if (drift !== 0) {
        drifts.push({ variantId, warehouseId, expected, actual, drift });
      }
    }

    return drifts;
  }
}
