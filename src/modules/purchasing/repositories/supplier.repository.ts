import { ClientSession, Types } from 'mongoose';
import { SupplierModel, ISupplier } from '../models/supplier.model';

export interface SupplierFilter {
  search?: string;
  isActive?: boolean;
  currency?: string;
  isDeleted?: boolean;
}

export class SupplierRepository {
  async create(data: Partial<ISupplier>, session?: ClientSession): Promise<ISupplier> {
    const docs = await SupplierModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string): Promise<ISupplier | null> {
    return SupplierModel.findById(new Types.ObjectId(id));
  }

  async findByCode(code: string): Promise<ISupplier | null> {
    return SupplierModel.findOne({ code: code.toUpperCase().trim() });
  }

  async findAll(
    filter: SupplierFilter = {},
    skip: number = 0,
    limit: number = 20
  ): Promise<{ suppliers: ISupplier[]; total: number }> {
    const query: Record<string, any> = {
      isDeleted: filter.isDeleted ?? false
    };

    if (filter.search) {
      query.$or = [
        { name: { $regex: filter.search, $options: 'i' } },
        { code: { $regex: filter.search, $options: 'i' } },
        { email: { $regex: filter.search, $options: 'i' } }
      ];
    }

    if (filter.isActive !== undefined) {
      query.isActive = filter.isActive;
    }

    if (filter.currency) {
      query.currency = filter.currency.toUpperCase();
    }

    const [suppliers, total] = await Promise.all([
      SupplierModel.find(query).skip(skip).limit(limit).sort({ createdAt: -1 }),
      SupplierModel.countDocuments(query)
    ]);

    return { suppliers, total };
  }

  async update(id: string, data: Partial<ISupplier>): Promise<ISupplier | null> {
    return SupplierModel.findByIdAndUpdate(
      new Types.ObjectId(id),
      { $set: data },
      { new: true, runValidators: true }
    );
  }

  async softDelete(id: string): Promise<ISupplier | null> {
    return SupplierModel.findByIdAndUpdate(
      new Types.ObjectId(id),
      { $set: { isDeleted: true, isActive: false } },
      { new: true }
    );
  }
}

