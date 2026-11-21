import { ClientSession, Types } from 'mongoose';
import { SalesOrderModel, ISalesOrder, SalesOrderStatus } from '../models/sales-order.model';

export interface SalesOrderFilter {
  customerId?: string;
  warehouseId?: string;
  status?: SalesOrderStatus;
  search?: string;
}

export class SalesOrderRepository {
  async create(data: Partial<ISalesOrder>, session?: ClientSession): Promise<ISalesOrder> {
    const docs = await SalesOrderModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<ISalesOrder | null> {
    return SalesOrderModel.findById(new Types.ObjectId(id))
      .populate('customerId', 'name code email phone currency paymentTerms creditLimit currentOutstandingBalance allowBackorder')
      .populate('warehouseId', 'name code')
      .populate('items.productVariantId', 'name sku sellingPrice')
      .session(session || null);
  }

  async findAll(
    filter: SalesOrderFilter = {},
    skip: number = 0,
    limit: number = 20
  ): Promise<{ orders: ISalesOrder[]; total: number }> {
    const query: Record<string, any> = {};

    if (filter.customerId) query.customerId = new Types.ObjectId(filter.customerId);
    if (filter.warehouseId) query.warehouseId = new Types.ObjectId(filter.warehouseId);
    if (filter.status) query.status = filter.status;
    if (filter.search) {
      query.orderNumber = { $regex: filter.search, $options: 'i' };
    }

    const [total, orders] = await Promise.all([
      SalesOrderModel.countDocuments(query),
      SalesOrderModel.find(query)
        .populate('customerId', 'name code')
        .populate('warehouseId', 'name code')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
    ]);

    return { orders, total };
  }

  async update(id: string, data: Partial<ISalesOrder>, session?: ClientSession): Promise<ISalesOrder | null> {
    return SalesOrderModel.findByIdAndUpdate(
      new Types.ObjectId(id),
      { $set: data },
      { new: true, session }
    );
  }
}

