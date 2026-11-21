import { ClientSession, Types } from 'mongoose';
import { CustomerPriceListModel, ICustomerPriceList } from '../models/customer-price-list.model';

export class CustomerPriceListRepository {
  async upsert(data: Partial<ICustomerPriceList>, session?: ClientSession): Promise<ICustomerPriceList> {
    const query: Record<string, any> = {
      productVariantId: data.productVariantId,
      minOrderQty: data.minOrderQty ?? 1
    };

    if (data.customerId) {
      query.customerId = data.customerId;
    } else if (data.priceTier) {
      query.priceTier = data.priceTier;
    }

    return CustomerPriceListModel.findOneAndUpdate(
      query,
      { $set: data },
      { upsert: true, new: true, session }
    );
  }

  async findBestPrice(
    variantId: string,
    orderQty: number,
    customerId?: string,
    priceTier?: string
  ): Promise<ICustomerPriceList | null> {
    const now = new Date();
    const orConditions: any[] = [];

    if (customerId) {
      orConditions.push({ customerId: new Types.ObjectId(customerId) });
    }
    if (priceTier) {
      orConditions.push({ priceTier });
    }
    orConditions.push({ customerId: null, priceTier: null });

    const lists = await CustomerPriceListModel.find({
      productVariantId: new Types.ObjectId(variantId),
      isActive: true,
      minOrderQty: { $lte: orderQty },
      validFrom: { $lte: now },
      $or: [
        { validTo: { $exists: false } },
        { validTo: null },
        { validTo: { $gte: now } }
      ],
      $and: [{ $or: orConditions }]
    }).sort({ unitPrice: 1 });

    return lists[0] || null;
  }

  async listForCustomer(customerId: string): Promise<ICustomerPriceList[]> {
    return CustomerPriceListModel.find({
      customerId: new Types.ObjectId(customerId),
      isActive: true
    }).populate('productVariantId', 'name sku sellingPrice');
  }
}

