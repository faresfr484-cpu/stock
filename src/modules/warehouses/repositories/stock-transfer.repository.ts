import { ClientSession, Types } from 'mongoose';
import { StockTransferModel, IStockTransfer, TransferStatus } from '../models/stock-transfer.model';

export interface TransferFilter {
  sourceWarehouseId?: string;
  targetWarehouseId?: string;
  status?: TransferStatus;
}

export class StockTransferRepository {
  async create(data: Partial<IStockTransfer>, session?: ClientSession): Promise<IStockTransfer> {
    const docs = await StockTransferModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<IStockTransfer | null> {
    return StockTransferModel.findById(id)
      .populate('sourceWarehouseId', 'name code')
      .populate('targetWarehouseId', 'name code')
      .populate('items.productVariantId', 'name sku')
      .session(session || null);
  }

  async findByTransferNumber(transferNumber: string, session?: ClientSession): Promise<IStockTransfer | null> {
    return StockTransferModel.findOne({ transferNumber: transferNumber.toUpperCase().trim() })
      .populate('sourceWarehouseId', 'name code')
      .populate('targetWarehouseId', 'name code')
      .populate('items.productVariantId', 'name sku')
      .session(session || null);
  }

  async findAll(
    filter: TransferFilter = {},
    skip: number = 0,
    limit: number = 20
  ): Promise<{ transfers: IStockTransfer[]; total: number }> {
    const query: Record<string, any> = {};

    if (filter.sourceWarehouseId) query.sourceWarehouseId = new Types.ObjectId(filter.sourceWarehouseId);
    if (filter.targetWarehouseId) query.targetWarehouseId = new Types.ObjectId(filter.targetWarehouseId);
    if (filter.status) query.status = filter.status;

    const [transfers, total] = await Promise.all([
      StockTransferModel.find(query)
        .populate('sourceWarehouseId', 'name code')
        .populate('targetWarehouseId', 'name code')
        .populate('items.productVariantId', 'name sku')
        .skip(skip)
        .limit(limit)
        .sort({ createdAt: -1 }),
      StockTransferModel.countDocuments(query)
    ]);

    return { transfers, total };
  }

  async update(id: string, updateData: Partial<IStockTransfer>, session?: ClientSession): Promise<IStockTransfer | null> {
    return StockTransferModel.findByIdAndUpdate(id, { $set: updateData }, { new: true, session });
  }
}

