import { ClientSession, Types } from 'mongoose';
import { ProductModel, IProduct, ProductType } from '../models/product.model';

export interface ProductFilter {
  categoryId?: string;
  type?: ProductType;
  isActive?: boolean;
  isDeleted?: boolean;
  search?: string;
}

export class ProductRepository {
  async create(data: Partial<IProduct>, session?: ClientSession): Promise<IProduct> {
    const docs = await ProductModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<IProduct | null> {
    return ProductModel.findOne({ _id: id, isDeleted: false })
      .populate('categoryId', 'name slug path')
      .session(session || null);
  }

  async findByCode(code: string, session?: ClientSession): Promise<IProduct | null> {
    return ProductModel.findOne({ code: code.toUpperCase().trim(), isDeleted: false })
      .populate('categoryId', 'name slug path')
      .session(session || null);
  }

  async findAll(
    filter: ProductFilter = {},
    skip: number = 0,
    limit: number = 20,
    sortBy: string = 'createdAt',
    sortOrder: 'asc' | 'desc' = 'desc'
  ): Promise<{ products: IProduct[]; total: number }> {
    const query: Record<string, any> = {
      isDeleted: filter.isDeleted ?? false
    };

    if (filter.categoryId) query.categoryId = new Types.ObjectId(filter.categoryId);
    if (filter.type) query.type = filter.type;
    if (filter.isActive !== undefined) query.isActive = filter.isActive;
    if (filter.search) {
      query.$text = { $search: filter.search };
    }

    const sortOptions: Record<string, 1 | -1> = {
      [sortBy]: sortOrder === 'desc' ? -1 : 1
    };

    const [products, total] = await Promise.all([
      ProductModel.find(query)
        .populate('categoryId', 'name slug path')
        .skip(skip)
        .limit(limit)
        .sort(sortOptions),
      ProductModel.countDocuments(query)
    ]);

    return { products, total };
  }

  async update(id: string, updateData: Partial<IProduct>, session?: ClientSession): Promise<IProduct | null> {
    return ProductModel.findOneAndUpdate(
      { _id: id, isDeleted: false },
      { $set: updateData },
      { new: true, session }
    ).populate('categoryId', 'name slug path');
  }

  async softDelete(id: string, session?: ClientSession): Promise<IProduct | null> {
    return ProductModel.findOneAndUpdate(
      { _id: id, isDeleted: false },
      { $set: { isDeleted: true, isActive: false } },
      { new: true, session }
    );
  }

  async countActive(session?: ClientSession): Promise<number> {
    return ProductModel.countDocuments({ isDeleted: false }).session(session || null);
  }
}

