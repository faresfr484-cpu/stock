import { ClientSession, Types } from 'mongoose';
import { GoodsReceiptModel, IGoodsReceipt } from '../models/goods-receipt.model';

export class GoodsReceiptRepository {
  async create(data: Partial<IGoodsReceipt>, session?: ClientSession): Promise<IGoodsReceipt> {
    const docs = await GoodsReceiptModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<IGoodsReceipt | null> {
    return GoodsReceiptModel.findById(new Types.ObjectId(id))
      .populate('purchaseOrderId', 'orderNumber status expectedDeliveryDate')
      .populate('supplierId', 'name code')
      .populate('warehouseId', 'name code')
      .populate('items.productVariantId', 'name sku barcode')
      .populate('receivedBy', 'firstName lastName email')
      .session(session || null);
  }

  async findByReceiptNumber(receiptNumber: string): Promise<IGoodsReceipt | null> {
    return GoodsReceiptModel.findOne({ receiptNumber: receiptNumber.toUpperCase().trim() })
      .populate('purchaseOrderId', 'orderNumber status')
      .populate('supplierId', 'name code')
      .populate('warehouseId', 'name code')
      .populate('items.productVariantId', 'name sku barcode');
  }

  async findByPurchaseOrder(poId: string): Promise<IGoodsReceipt[]> {
    return GoodsReceiptModel.find({ purchaseOrderId: new Types.ObjectId(poId) })
      .populate('items.productVariantId', 'name sku')
      .sort({ receivedDate: 1 });
  }

  async findAll(
    filter: { supplierId?: string; purchaseOrderId?: string; warehouseId?: string } = {},
    skip: number = 0,
    limit: number = 20
  ): Promise<{ receipts: IGoodsReceipt[]; total: number }> {
    const query: Record<string, any> = {};

    if (filter.supplierId) query.supplierId = new Types.ObjectId(filter.supplierId);
    if (filter.purchaseOrderId) query.purchaseOrderId = new Types.ObjectId(filter.purchaseOrderId);
    if (filter.warehouseId) query.warehouseId = new Types.ObjectId(filter.warehouseId);

    const [receipts, total] = await Promise.all([
      GoodsReceiptModel.find(query)
        .populate('purchaseOrderId', 'orderNumber')
        .populate('supplierId', 'name code')
        .populate('warehouseId', 'name code')
        .skip(skip)
        .limit(limit)
        .sort({ receivedDate: -1 }),
      GoodsReceiptModel.countDocuments(query)
    ]);

    return { receipts, total };
  }
}

