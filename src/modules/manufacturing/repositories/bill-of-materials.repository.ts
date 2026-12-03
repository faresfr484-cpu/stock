import { ClientSession, Types } from 'mongoose';
import { BillOfMaterialsModel, IBillOfMaterials } from '../models/bill-of-materials.model';

export interface BOMFilter {
  productVariantId?: string;
  isActive?: boolean;
  search?: string;
}

export class BillOfMaterialsRepository {
  async create(data: Partial<IBillOfMaterials>, session?: ClientSession): Promise<IBillOfMaterials> {
    const docs = await BillOfMaterialsModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<IBillOfMaterials | null> {
    return BillOfMaterialsModel.findById(new Types.ObjectId(id))
      .populate('productVariantId', 'name sku sellingPrice')
      .populate('items.productVariantId', 'name sku standardCost')
      .populate('operations.workCenterId', 'name code costPerHour capacityPerHour')
      .session(session || null);
  }

  async findActiveByVariant(variantId: string, session?: ClientSession): Promise<IBillOfMaterials | null> {
    return BillOfMaterialsModel.findOne({
      productVariantId: new Types.ObjectId(variantId),
      isActive: true
    })
      .populate('productVariantId', 'name sku sellingPrice')
      .populate('items.productVariantId', 'name sku standardCost')
      .populate('operations.workCenterId', 'name code costPerHour capacityPerHour')
      .session(session || null);
  }

  async findAll(
    filter: BOMFilter = {},
    skip: number = 0,
    limit: number = 20
  ): Promise<{ boms: IBillOfMaterials[]; total: number }> {
    const query: Record<string, any> = {};

    if (filter.productVariantId) query.productVariantId = new Types.ObjectId(filter.productVariantId);
    if (filter.isActive !== undefined) query.isActive = filter.isActive;
    if (filter.search) {
      query.$or = [
        { name: { $regex: filter.search, $options: 'i' } },
        { bomNumber: { $regex: filter.search, $options: 'i' } }
      ];
    }

    const [total, boms] = await Promise.all([
      BillOfMaterialsModel.countDocuments(query),
      BillOfMaterialsModel.find(query)
        .populate('productVariantId', 'name sku')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
    ]);

    return { boms, total };
  }

  async update(id: string, data: Partial<IBillOfMaterials>, session?: ClientSession): Promise<IBillOfMaterials | null> {
    return BillOfMaterialsModel.findByIdAndUpdate(
      new Types.ObjectId(id),
      { $set: data },
      { new: true, session }
    );
  }
}

