import { ClientSession, Types } from 'mongoose';
import { UomConversionModel, IUomConversion } from '../models/uom-conversion.model';

export class UomConversionRepository {
  async create(data: Partial<IUomConversion>, session?: ClientSession): Promise<IUomConversion> {
    const docs = await UomConversionModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findConversion(
    fromUom: string,
    toUom: string,
    productId?: string,
    session?: ClientSession
  ): Promise<IUomConversion | null> {
    const from = fromUom.toLowerCase().trim();
    const to = toUom.toLowerCase().trim();

    // 1. Try product-specific conversion first
    if (productId) {
      const specific = await UomConversionModel.findOne({
        fromUom: from,
        toUom: to,
        productId: new Types.ObjectId(productId)
      }).session(session || null);

      if (specific) return specific;
    }

    // 2. Fallback to generic tenant-wide conversion
    return UomConversionModel.findOne({
      fromUom: from,
      toUom: to,
      productId: null
    }).session(session || null);
  }

  async findAll(productId?: string): Promise<IUomConversion[]> {
    const query: Record<string, any> = {};
    if (productId) {
      query.$or = [{ productId: new Types.ObjectId(productId) }, { productId: null }];
    }
    return UomConversionModel.find(query).sort({ fromUom: 1, toUom: 1 });
  }

  async delete(id: string, session?: ClientSession): Promise<IUomConversion | null> {
    return UomConversionModel.findByIdAndDelete(id, { session });
  }
}

