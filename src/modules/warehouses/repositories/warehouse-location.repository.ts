import { ClientSession, Types } from 'mongoose';
import { WarehouseLocationModel, IWarehouseLocation, LocationType } from '../models/warehouse-location.model';

export interface LocationFilter {
  warehouseId?: string;
  type?: LocationType;
  zone?: string;
  isActive?: boolean;
  isDeleted?: boolean;
}

export class WarehouseLocationRepository {
  async create(data: Partial<IWarehouseLocation>, session?: ClientSession): Promise<IWarehouseLocation> {
    const docs = await WarehouseLocationModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<IWarehouseLocation | null> {
    return WarehouseLocationModel.findOne({ _id: id, isDeleted: false })
      .populate('warehouseId', 'name code')
      .session(session || null);
  }

  async findByCode(warehouseId: string, code: string, session?: ClientSession): Promise<IWarehouseLocation | null> {
    return WarehouseLocationModel.findOne({
      warehouseId: new Types.ObjectId(warehouseId),
      code: code.toUpperCase().trim(),
      isDeleted: false
    })
      .populate('warehouseId', 'name code')
      .session(session || null);
  }

  async findAnyByCode(code: string, session?: ClientSession): Promise<IWarehouseLocation | null> {
    return WarehouseLocationModel.findOne({
      code: code.toUpperCase().trim(),
      isDeleted: false
    })
      .populate('warehouseId', 'name code')
      .session(session || null);
  }

  async findAll(
    filter: LocationFilter = {},
    skip: number = 0,
    limit: number = 50
  ): Promise<{ locations: IWarehouseLocation[]; total: number }> {
    const query: Record<string, any> = {
      isDeleted: filter.isDeleted ?? false
    };

    if (filter.warehouseId) query.warehouseId = new Types.ObjectId(filter.warehouseId);
    if (filter.type) query.type = filter.type;
    if (filter.zone) query.zone = filter.zone;
    if (filter.isActive !== undefined) query.isActive = filter.isActive;

    const [locations, total] = await Promise.all([
      WarehouseLocationModel.find(query)
        .populate('warehouseId', 'name code')
        .skip(skip)
        .limit(limit)
        .sort({ code: 1 }),
      WarehouseLocationModel.countDocuments(query)
    ]);

    return { locations, total };
  }

  async update(id: string, updateData: Partial<IWarehouseLocation>, session?: ClientSession): Promise<IWarehouseLocation | null> {
    return WarehouseLocationModel.findOneAndUpdate(
      { _id: id, isDeleted: false },
      { $set: updateData },
      { new: true, session }
    );
  }

  async softDelete(id: string, session?: ClientSession): Promise<IWarehouseLocation | null> {
    return WarehouseLocationModel.findOneAndUpdate(
      { _id: id, isDeleted: false },
      { $set: { isDeleted: true, isActive: false } },
      { new: true, session }
    );
  }
}

