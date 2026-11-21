import { ClientSession, Types } from 'mongoose';
import { ShipmentModel, IShipment, ShipmentStatus } from '../models/shipment.model';

export interface ShipmentFilter {
  salesOrderId?: string;
  customerId?: string;
  status?: ShipmentStatus;
  search?: string;
}

export class ShipmentRepository {
  async create(data: Partial<IShipment>, session?: ClientSession): Promise<IShipment> {
    const docs = await ShipmentModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<IShipment | null> {
    return ShipmentModel.findById(new Types.ObjectId(id))
      .populate('salesOrderId', 'orderNumber status')
      .populate('customerId', 'name code')
      .populate('warehouseId', 'name code')
      .populate('items.productVariantId', 'name sku')
      .session(session || null);
  }

  async findAll(
    filter: ShipmentFilter = {},
    skip: number = 0,
    limit: number = 20
  ): Promise<{ shipments: IShipment[]; total: number }> {
    const query: Record<string, any> = {};

    if (filter.salesOrderId) query.salesOrderId = new Types.ObjectId(filter.salesOrderId);
    if (filter.customerId) query.customerId = new Types.ObjectId(filter.customerId);
    if (filter.status) query.status = filter.status;
    if (filter.search) {
      query.shipmentNumber = { $regex: filter.search, $options: 'i' };
    }

    const [total, shipments] = await Promise.all([
      ShipmentModel.countDocuments(query),
      ShipmentModel.find(query)
        .populate('customerId', 'name code')
        .populate('salesOrderId', 'orderNumber')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
    ]);

    return { shipments, total };
  }

  async update(id: string, data: Partial<IShipment>, session?: ClientSession): Promise<IShipment | null> {
    return ShipmentModel.findByIdAndUpdate(
      new Types.ObjectId(id),
      { $set: data },
      { new: true, session }
    );
  }
}

