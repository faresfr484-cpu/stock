import { ClientSession, Types } from 'mongoose';
import { StockMovementModel, IStockMovement } from '../models/stock-movement.model';

export class StockMovementRepository {
  async findById(id: string): Promise<IStockMovement | null> {
    return StockMovementModel.findById(new Types.ObjectId(id));
  }

  async findByIdempotencyKey(tenantId: string, key: string): Promise<IStockMovement | null> {
    return StockMovementModel.findOne({ tenantId: new Types.ObjectId(tenantId), idempotencyKey: key }).setOptions({
      bypassTenantContext: true
    });
  }

  async create(
    data: Partial<IStockMovement>,
    session?: ClientSession
  ): Promise<IStockMovement> {
    const [movement] = await StockMovementModel.create([data], { session });
    return movement;
  }

  async getStockCard(
    variantId: string,
    warehouseId?: string,
    dateFrom?: Date,
    dateTo?: Date,
    page: number = 1,
    limit: number = 50
  ): Promise<{ data: any[]; total: number; page: number; limit: number }> {
    const matchStage: Record<string, any> = {
      productVariantId: new Types.ObjectId(variantId)
    };

    if (warehouseId) {
      matchStage.warehouseId = new Types.ObjectId(warehouseId);
    }

    if (dateFrom || dateTo) {
      matchStage.createdAt = {};
      if (dateFrom) matchStage.createdAt.$gte = dateFrom;
      if (dateTo) matchStage.createdAt.$lte = dateTo;
    }

    const skip = (page - 1) * limit;

    const [countResult, data] = await Promise.all([
      StockMovementModel.aggregate([{ $match: matchStage }, { $count: 'total' }]),
      StockMovementModel.aggregate([
        { $match: matchStage },
        { $sort: { createdAt: 1 } },
        {
          $setWindowFields: {
            partitionBy: null,
            sortBy: { createdAt: 1 },
            output: {
              runningBalance: {
                $sum: '$quantity',
                window: {
                  documents: ['unbounded', 'current']
                }
              }
            }
          }
        },
        { $skip: skip },
        { $limit: limit }
      ])
    ]);

    const total = countResult[0]?.total ?? 0;
    return { data, total, page, limit };
  }

  async listMovements(
    filters: {
      variantId?: string;
      warehouseId?: string;
      type?: string;
      dateFrom?: Date;
      dateTo?: Date;
    },
    page: number = 1,
    limit: number = 20
  ): Promise<{ data: IStockMovement[]; total: number; page: number; limit: number }> {
    const query: Record<string, any> = {};

    if (filters.variantId) {
      query.productVariantId = new Types.ObjectId(filters.variantId);
    }
    if (filters.warehouseId) {
      query.warehouseId = new Types.ObjectId(filters.warehouseId);
    }
    if (filters.type) {
      query.type = filters.type;
    }
    if (filters.dateFrom || filters.dateTo) {
      query.createdAt = {};
      if (filters.dateFrom) query.createdAt.$gte = filters.dateFrom;
      if (filters.dateTo) query.createdAt.$lte = filters.dateTo;
    }

    const skip = (page - 1) * limit;
    const [total, data] = await Promise.all([
      StockMovementModel.countDocuments(query),
      StockMovementModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit)
    ]);

    return { data, total, page, limit };
  }
}
