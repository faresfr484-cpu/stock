import { ClientSession, Types } from 'mongoose';
import { WorkOrderModel, IWorkOrder, WorkOrderStatus } from '../models/work-order.model';

export interface WorkOrderFilter {
  productVariantId?: string;
  warehouseId?: string;
  status?: WorkOrderStatus;
  search?: string;
}

export class WorkOrderRepository {
  async create(data: Partial<IWorkOrder>, session?: ClientSession): Promise<IWorkOrder> {
    const docs = await WorkOrderModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<IWorkOrder | null> {
    return WorkOrderModel.findById(new Types.ObjectId(id))
      .populate('productVariantId', 'name sku standardCost')
      .populate('bomId')
      .populate('warehouseId', 'name code')
      .populate('salesOrderId', 'orderNumber')
      .session(session || null);
  }

  async findAll(
    filter: WorkOrderFilter = {},
    skip: number = 0,
    limit: number = 20
  ): Promise<{ orders: IWorkOrder[]; total: number }> {
    const query: Record<string, any> = {};

    if (filter.productVariantId) query.productVariantId = new Types.ObjectId(filter.productVariantId);
    if (filter.warehouseId) query.warehouseId = new Types.ObjectId(filter.warehouseId);
    if (filter.status) query.status = filter.status;
    if (filter.search) {
      query.orderNumber = { $regex: filter.search, $options: 'i' };
    }

    const [total, orders] = await Promise.all([
      WorkOrderModel.countDocuments(query),
      WorkOrderModel.find(query)
        .populate('productVariantId', 'name sku')
        .populate('warehouseId', 'name code')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
    ]);

    return { orders, total };
  }

  async update(id: string, data: Partial<IWorkOrder>, session?: ClientSession): Promise<IWorkOrder | null> {
    return WorkOrderModel.findByIdAndUpdate(
      new Types.ObjectId(id),
      { $set: data },
      { new: true, session }
    );
  }
}

