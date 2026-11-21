import { ClientSession, Types } from 'mongoose';
import { SupplierPriceListModel, ISupplierPriceList } from '../models/supplier-price-list.model';

export class SupplierPriceListRepository {
  async upsert(data: Partial<ISupplierPriceList>, session?: ClientSession): Promise<ISupplierPriceList> {
    const filter = {
      supplierId: data.supplierId,
      productVariantId: data.productVariantId,
      minOrderQty: data.minOrderQty ?? 1
    };

    return SupplierPriceListModel.findOneAndUpdate(
      filter,
      { $set: data },
      { upsert: true, new: true, session, runValidators: true }
    );
  }

  async findBySupplierAndVariant(
    supplierId: string,
    variantId: string,
    orderQty: number = 1
  ): Promise<ISupplierPriceList | null> {
    return SupplierPriceListModel.findOne({
      supplierId: new Types.ObjectId(supplierId),
      productVariantId: new Types.ObjectId(variantId),
      minOrderQty: { $lte: orderQty },
      isActive: true,
      $or: [{ validTo: null }, { validTo: { $gte: new Date() } }]
    }).sort({ minOrderQty: -1 });
  }

  async findBestPriceForVariant(
    variantId: string,
    orderQty: number = 1
  ): Promise<ISupplierPriceList | null> {
    return SupplierPriceListModel.findOne({
      productVariantId: new Types.ObjectId(variantId),
      minOrderQty: { $lte: orderQty },
      isActive: true,
      $or: [{ validTo: null }, { validTo: { $gte: new Date() } }]
    })
      .sort({ unitPrice: 1 })
      .populate('supplierId', 'name code rating score');
  }

  async listForVariant(variantId: string): Promise<ISupplierPriceList[]> {
    return SupplierPriceListModel.find({
      productVariantId: new Types.ObjectId(variantId),
      isActive: true
    })
      .sort({ unitPrice: 1 })
      .populate('supplierId', 'name code rating score');
  }

  async listForSupplier(supplierId: string): Promise<ISupplierPriceList[]> {
    return SupplierPriceListModel.find({
      supplierId: new Types.ObjectId(supplierId),
      isActive: true
    })
      .sort({ createdAt: -1 })
      .populate('productVariantId', 'name sku barcode');
  }

  async delete(id: string): Promise<boolean> {
    const res = await SupplierPriceListModel.findByIdAndDelete(new Types.ObjectId(id));
    return !!res;
  }
}

