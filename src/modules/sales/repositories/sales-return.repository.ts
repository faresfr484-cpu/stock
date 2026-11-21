import { ClientSession, Types } from 'mongoose';
import { SalesReturnModel, ISalesReturn, SalesReturnStatus } from '../models/sales-return.model';

export interface SalesReturnFilter {
  salesOrderId?: string;
  customerId?: string;
  status?: SalesReturnStatus;
  search?: string;
}

export class SalesReturnRepository {
  async create(data: Partial<ISalesReturn>, session?: ClientSession): Promise<ISalesReturn> {
    const docs = await SalesReturnModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<ISalesReturn | null> {
    return SalesReturnModel.findById(new Types.ObjectId(id))
      .populate('salesOrderId', 'orderNumber status')
      .populate('customerId', 'name code')
      .populate('warehouseId', 'name code')
      .populate('items.productVariantId', 'name sku')
      .session(session || null);
  }

  async findAll(
    filter: SalesReturnFilter = {},
    skip: number = 0,
    limit: number = 20
  ): Promise<{ returns: ISalesReturn[]; total: number }> {
    const query: Record<string, any> = {};

    if (filter.salesOrderId) query.salesOrderId = new Types.ObjectId(filter.salesOrderId);
    if (filter.customerId) query.customerId = new Types.ObjectId(filter.customerId);
    if (filter.status) query.status = filter.status;
    if (filter.search) {
      query.returnNumber = { $regex: filter.search, $options: 'i' };
    }

    const [total, returns] = await Promise.all([
      SalesReturnModel.countDocuments(query),
      SalesReturnModel.find(query)
        .populate('customerId', 'name code')
        .populate('salesOrderId', 'orderNumber')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
    ]);

    return { returns, total };
  }

  async update(id: string, data: Partial<ISalesReturn>, session?: ClientSession): Promise<ISalesReturn | null> {
    return SalesReturnModel.findByIdAndUpdate(
      new Types.ObjectId(id),
      { $set: data },
      { new: true, session }
    );
  }
}

