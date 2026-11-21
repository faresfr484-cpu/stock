import { ClientSession, Types } from 'mongoose';
import { PurchaseOrderModel, IPurchaseOrder, PurchaseOrderStatus } from '../models/purchase-order.model';

export interface PurchaseOrderFilter {
  supplierId?: string;
  warehouseId?: string;
  status?: PurchaseOrderStatus;
  dateFrom?: Date;
  dateTo?: Date;
}

export class PurchaseOrderRepository {
  async create(data: Partial<IPurchaseOrder>, session?: ClientSession): Promise<IPurchaseOrder> {
    const docs = await PurchaseOrderModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<IPurchaseOrder | null> {
    return PurchaseOrderModel.findById(new Types.ObjectId(id))
      .populate('supplierId', 'name code email phone paymentTerms score')
      .populate('warehouseId', 'name code')
      .populate('items.productVariantId', 'name sku barcode')
      .session(session || null);
  }

  async findByOrderNumber(orderNumber: string, session?: ClientSession): Promise<IPurchaseOrder | null> {
    return PurchaseOrderModel.findOne({ orderNumber: orderNumber.toUpperCase().trim() })
      .populate('supplierId', 'name code email phone paymentTerms score')
      .populate('warehouseId', 'name code')
      .populate('items.productVariantId', 'name sku barcode')
      .session(session || null);
  }

  async findAll(
    filter: PurchaseOrderFilter = {},
    skip: number = 0,
    limit: number = 20
  ): Promise<{ orders: IPurchaseOrder[]; total: number }> {
    const query: Record<string, any> = {};

    if (filter.supplierId) query.supplierId = new Types.ObjectId(filter.supplierId);
    if (filter.warehouseId) query.warehouseId = new Types.ObjectId(filter.warehouseId);
    if (filter.status) query.status = filter.status;
    if (filter.dateFrom || filter.dateTo) {
      query.orderDate = {};
      if (filter.dateFrom) query.orderDate.$gte = filter.dateFrom;
      if (filter.dateTo) query.orderDate.$lte = filter.dateTo;
    }

    const [orders, total] = await Promise.all([
      PurchaseOrderModel.find(query)
        .populate('supplierId', 'name code')
        .populate('warehouseId', 'name code')
        .populate('items.productVariantId', 'name sku')
        .skip(skip)
        .limit(limit)
        .sort({ createdAt: -1 }),
      PurchaseOrderModel.countDocuments(query)
    ]);

    return { orders, total };
  }

  async update(id: string, data: Partial<IPurchaseOrder>, session?: ClientSession): Promise<IPurchaseOrder | null> {
    return PurchaseOrderModel.findByIdAndUpdate(
      new Types.ObjectId(id),
      { $set: data },
      { new: true, session, runValidators: true }
    );
  }
}

