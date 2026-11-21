import { ClientSession, Types } from 'mongoose';
import { CustomerModel, ICustomer } from '../models/customer.model';

export interface CustomerFilter {
  search?: string;
  isActive?: boolean;
  priceTier?: string;
}

export class CustomerRepository {
  async create(data: Partial<ICustomer>, session?: ClientSession): Promise<ICustomer> {
    const docs = await CustomerModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<ICustomer | null> {
    return CustomerModel.findOne({ _id: new Types.ObjectId(id), isDeleted: false }).session(session || null);
  }

  async findByCode(code: string, session?: ClientSession): Promise<ICustomer | null> {
    return CustomerModel.findOne({ code: code.toUpperCase().trim(), isDeleted: false }).session(session || null);
  }

  async findAll(
    filter: CustomerFilter = {},
    skip: number = 0,
    limit: number = 20
  ): Promise<{ customers: ICustomer[]; total: number }> {
    const query: Record<string, any> = { isDeleted: false };

    if (filter.isActive !== undefined) query.isActive = filter.isActive;
    if (filter.priceTier) query.priceTier = filter.priceTier;
    if (filter.search) {
      query.$or = [
        { name: { $regex: filter.search, $options: 'i' } },
        { code: { $regex: filter.search, $options: 'i' } },
        { email: { $regex: filter.search, $options: 'i' } }
      ];
    }

    const [total, customers] = await Promise.all([
      CustomerModel.countDocuments(query),
      CustomerModel.find(query).sort({ name: 1 }).skip(skip).limit(limit)
    ]);

    return { customers, total };
  }

  async update(id: string, data: Partial<ICustomer>, session?: ClientSession): Promise<ICustomer | null> {
    return CustomerModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), isDeleted: false },
      { $set: data },
      { new: true, session }
    );
  }

  async adjustBalance(id: string, amount: number, session?: ClientSession): Promise<ICustomer | null> {
    return CustomerModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), isDeleted: false },
      { $inc: { currentOutstandingBalance: amount } },
      { new: true, session }
    );
  }

  async softDelete(id: string, session?: ClientSession): Promise<ICustomer | null> {
    return CustomerModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), isDeleted: false },
      { $set: { isDeleted: true, isActive: false } },
      { new: true, session }
    );
  }
}

