import { ClientSession, Types } from 'mongoose';
import { ProductVariantModel, IProductVariant } from '../models/product-variant.model';

export interface VariantFilter {
  productId?: string;
  isActive?: boolean;
  isDeleted?: boolean;
  search?: string;
}

export class ProductVariantRepository {
  async create(data: Partial<IProductVariant>, session?: ClientSession): Promise<IProductVariant> {
    const docs = await ProductVariantModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<IProductVariant | null> {
    return ProductVariantModel.findOne({ _id: id, isDeleted: false })
      .populate('productId')
      .session(session || null);
  }

  async findBySku(sku: string, session?: ClientSession): Promise<IProductVariant | null> {
    return ProductVariantModel.findOne({ sku: sku.toUpperCase().trim(), isDeleted: false })
      .populate('productId')
      .session(session || null);
  }

  async findByBarcode(barcode: string, session?: ClientSession): Promise<IProductVariant | null> {
    return ProductVariantModel.findOne({ barcode: barcode.trim(), isDeleted: false })
      .populate('productId')
      .session(session || null);
  }

  async findByProductId(productId: string, session?: ClientSession): Promise<IProductVariant[]> {
    return ProductVariantModel.find({
      productId: new Types.ObjectId(productId),
      isDeleted: false
    })
      .sort({ sku: 1 })
      .session(session || null);
  }

  async findAll(
    filter: VariantFilter = {},
    skip: number = 0,
    limit: number = 20
  ): Promise<{ variants: IProductVariant[]; total: number }> {
    const query: Record<string, any> = {
      isDeleted: filter.isDeleted ?? false
    };

    if (filter.productId) query.productId = new Types.ObjectId(filter.productId);
    if (filter.isActive !== undefined) query.isActive = filter.isActive;
    if (filter.search) {
      query.$text = { $search: filter.search };
    }

    const [variants, total] = await Promise.all([
      ProductVariantModel.find(query).populate('productId').skip(skip).limit(limit).sort({ createdAt: -1 }),
      ProductVariantModel.countDocuments(query)
    ]);

    return { variants, total };
  }

  async update(id: string, updateData: Partial<IProductVariant>, session?: ClientSession): Promise<IProductVariant | null> {
    return ProductVariantModel.findOneAndUpdate(
      { _id: id, isDeleted: false },
      { $set: updateData },
      { new: true, session }
    ).populate('productId');
  }

  async softDelete(id: string, session?: ClientSession): Promise<IProductVariant | null> {
    return ProductVariantModel.findOneAndUpdate(
      { _id: id, isDeleted: false },
      { $set: { isDeleted: true, isActive: false } },
      { new: true, session }
    );
  }
}

