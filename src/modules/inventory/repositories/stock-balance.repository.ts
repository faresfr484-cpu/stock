import { ClientSession, Types } from 'mongoose';
import { StockBalanceModel, IStockBalance } from '../models/stock-balance.model';
import { BadRequestError } from '../../../core/errors/app-error';

export class StockBalanceRepository {
  async findBalance(
    variantId: string,
    warehouseId: string,
    locationId?: string | null,
    batchId?: string | null
  ): Promise<IStockBalance | null> {
    const query: Record<string, any> = {
      productVariantId: new Types.ObjectId(variantId),
      warehouseId: new Types.ObjectId(warehouseId)
    };
    if (locationId !== undefined && locationId !== null) {
      query.locationId = new Types.ObjectId(locationId);
    }
    if (batchId !== undefined && batchId !== null) {
      query.batchId = new Types.ObjectId(batchId);
    }
    return StockBalanceModel.findOne(query);
  }

  async upsertBalance(
    variantId: string,
    warehouseId: string,
    locationId?: string | null,
    batchId?: string | null,
    session?: ClientSession
  ): Promise<IStockBalance> {
    const filter: Record<string, any> = {
      productVariantId: new Types.ObjectId(variantId),
      warehouseId: new Types.ObjectId(warehouseId),
      locationId: locationId ? new Types.ObjectId(locationId) : null,
      batchId: batchId ? new Types.ObjectId(batchId) : null
    };

    const doc = await StockBalanceModel.findOneAndUpdate(
      filter,
      { $setOnInsert: { onHandQuantity: 0, reservedQuantity: 0, availableQuantity: 0, unitCost: 0, version: 0 } },
      { upsert: true, new: true, session, setDefaultsOnInsert: true }
    );

    return doc!;
  }

  async atomicIncrease(
    balanceId: string,
    qty: number,
    unitCost: number,
    session?: ClientSession
  ): Promise<IStockBalance> {
    const totalValue = qty * unitCost;

    // Use pipeline update to compute weighted average cost atomically
    const doc = await StockBalanceModel.findByIdAndUpdate(
      new Types.ObjectId(balanceId),
      [
        {
          $set: {
            unitCost: {
              $cond: [
                { $eq: ['$onHandQuantity', 0] },
                unitCost,
                {
                  $divide: [
                    {
                      $add: [
                        { $multiply: ['$onHandQuantity', '$unitCost'] },
                        totalValue
                      ]
                    },
                    { $add: ['$onHandQuantity', qty] }
                  ]
                }
              ]
            },
            onHandQuantity: { $add: ['$onHandQuantity', qty] },
            availableQuantity: { $add: ['$availableQuantity', qty] },
            version: { $add: ['$version', 1] }
          }
        }
      ],
      { new: true, session }
    );

    return doc!;
  }

  async atomicDecreaseAvailable(
    balanceId: string,
    qty: number,
    session?: ClientSession
  ): Promise<IStockBalance> {
    const doc = await StockBalanceModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(balanceId),
        availableQuantity: { $gte: qty }
      },
      {
        $inc: {
          onHandQuantity: -qty,
          availableQuantity: -qty,
          version: 1
        }
      },
      { new: true, session }
    );

    if (!doc) {
      throw new BadRequestError('Insufficient stock');
    }

    return doc;
  }

  async reserve(
    balanceId: string,
    qty: number,
    session?: ClientSession
  ): Promise<IStockBalance> {
    const doc = await StockBalanceModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(balanceId),
        availableQuantity: { $gte: qty }
      },
      {
        $inc: {
          reservedQuantity: qty,
          availableQuantity: -qty,
          version: 1
        }
      },
      { new: true, session }
    );

    if (!doc) {
      throw new BadRequestError('Insufficient stock to reserve');
    }

    return doc;
  }

  async releaseReserve(
    balanceId: string,
    qty: number,
    session?: ClientSession
  ): Promise<IStockBalance> {
    const doc = await StockBalanceModel.findByIdAndUpdate(
      new Types.ObjectId(balanceId),
      {
        $inc: {
          reservedQuantity: -qty,
          availableQuantity: qty,
          version: 1
        }
      },
      { new: true, session }
    );

    return doc!;
  }

  async listBalances(
    filters: { warehouseId?: string; variantId?: string },
    page: number = 1,
    limit: number = 20
  ): Promise<{ data: IStockBalance[]; total: number; page: number; limit: number }> {
    const query: Record<string, any> = {};

    if (filters.warehouseId) {
      query.warehouseId = new Types.ObjectId(filters.warehouseId);
    }
    if (filters.variantId) {
      query.productVariantId = new Types.ObjectId(filters.variantId);
    }

    const skip = (page - 1) * limit;
    const [total, data] = await Promise.all([
      StockBalanceModel.countDocuments(query),
      StockBalanceModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit)
    ]);

    return { data, total, page, limit };
  }
}
