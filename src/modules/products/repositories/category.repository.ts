import { ClientSession, Types } from 'mongoose';
import { CategoryModel, ICategory } from '../models/category.model';

export interface CategoryFilter {
  parentId?: string | null;
  search?: string;
  isDeleted?: boolean;
}

export class CategoryRepository {
  async create(data: Partial<ICategory>, session?: ClientSession): Promise<ICategory> {
    const docs = await CategoryModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<ICategory | null> {
    return CategoryModel.findOne({ _id: id, isDeleted: false }).session(session || null);
  }

  async findBySlug(slug: string, session?: ClientSession): Promise<ICategory | null> {
    return CategoryModel.findOne({ slug: slug.toLowerCase().trim(), isDeleted: false }).session(session || null);
  }

  async findAll(
    filter: CategoryFilter = {},
    skip: number = 0,
    limit: number = 100
  ): Promise<{ categories: ICategory[]; total: number }> {
    const query: Record<string, any> = {
      isDeleted: filter.isDeleted ?? false
    };

    if (filter.parentId !== undefined) {
      query.parentId = filter.parentId ? new Types.ObjectId(filter.parentId) : null;
    }

    if (filter.search) {
      query.$text = { $search: filter.search };
    }

    const [categories, total] = await Promise.all([
      CategoryModel.find(query).skip(skip).limit(limit).sort({ path: 1, name: 1 }),
      CategoryModel.countDocuments(query)
    ]);

    return { categories, total };
  }

  async update(id: string, updateData: Partial<ICategory>, session?: ClientSession): Promise<ICategory | null> {
    return CategoryModel.findOneAndUpdate(
      { _id: id, isDeleted: false },
      { $set: updateData },
      { new: true, session }
    );
  }

  async softDelete(id: string, session?: ClientSession): Promise<ICategory | null> {
    return CategoryModel.findOneAndUpdate(
      { _id: id, isDeleted: false },
      { $set: { isDeleted: true } },
      { new: true, session }
    );
  }
}

