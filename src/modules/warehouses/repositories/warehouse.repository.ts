import { ClientSession, Types } from 'mongoose';
import { WarehouseModel, IWarehouse } from '../models/warehouse.model';

export interface WarehouseFilter {
  departmentId?: string;
  isActive?: boolean;
  isDeleted?: boolean;
  search?: string;
}

export class WarehouseRepository {
  async create(data: Partial<IWarehouse>, session?: ClientSession): Promise<IWarehouse> {
    const docs = await WarehouseModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<IWarehouse | null> {
    return WarehouseModel.findOne({ _id: id, isDeleted: false })
      .populate('departmentId', 'name code')
      .populate('managerUserId', 'firstName lastName email')
      .session(session || null);
  }

  async findByCode(code: string, session?: ClientSession): Promise<IWarehouse | null> {
    return WarehouseModel.findOne({ code: code.toUpperCase().trim(), isDeleted: false })
      .populate('departmentId', 'name code')
      .session(session || null);
  }

  async findAll(
    filter: WarehouseFilter = {},
    skip: number = 0,
    limit: number = 20,
    sortBy: string = 'createdAt',
    sortOrder: 'asc' | 'desc' = 'desc'
  ): Promise<{ warehouses: IWarehouse[]; total: number }> {
    const query: Record<string, any> = {
      isDeleted: filter.isDeleted ?? false
    };

    if (filter.departmentId) query.departmentId = new Types.ObjectId(filter.departmentId);
    if (filter.isActive !== undefined) query.isActive = filter.isActive;
    if (filter.search) {
      query.$text = { $search: filter.search };
    }

    const sortOptions: Record<string, 1 | -1> = {
      [sortBy]: sortOrder === 'desc' ? -1 : 1
    };

    const [warehouses, total] = await Promise.all([
      WarehouseModel.find(query)
        .populate('departmentId', 'name code')
        .populate('managerUserId', 'firstName lastName email')
        .skip(skip)
        .limit(limit)
        .sort(sortOptions),
      WarehouseModel.countDocuments(query)
    ]);

    return { warehouses, total };
  }

  async update(id: string, updateData: Partial<IWarehouse>, session?: ClientSession): Promise<IWarehouse | null> {
    return WarehouseModel.findOneAndUpdate(
      { _id: id, isDeleted: false },
      { $set: updateData },
      { new: true, session }
    );
  }

  async softDelete(id: string, session?: ClientSession): Promise<IWarehouse | null> {
    return WarehouseModel.findOneAndUpdate(
      { _id: id, isDeleted: false },
      { $set: { isDeleted: true, isActive: false } },
      { new: true, session }
    );
  }

  async countActive(session?: ClientSession): Promise<number> {
    return WarehouseModel.countDocuments({ isDeleted: false }).session(session || null);
  }
}

