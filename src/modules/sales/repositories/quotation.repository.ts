import { ClientSession, Types } from 'mongoose';
import { QuotationModel, IQuotation, QuotationStatus } from '../models/quotation.model';

export interface QuotationFilter {
  customerId?: string;
  status?: QuotationStatus;
  search?: string;
}

export class QuotationRepository {
  async create(data: Partial<IQuotation>, session?: ClientSession): Promise<IQuotation> {
    const docs = await QuotationModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<IQuotation | null> {
    return QuotationModel.findById(new Types.ObjectId(id))
      .populate('customerId', 'name code email phone currency paymentTerms')
      .populate('items.productVariantId', 'name sku sellingPrice')
      .session(session || null);
  }

  async findAll(
    filter: QuotationFilter = {},
    skip: number = 0,
    limit: number = 20
  ): Promise<{ quotations: IQuotation[]; total: number }> {
    const query: Record<string, any> = {};

    if (filter.customerId) query.customerId = new Types.ObjectId(filter.customerId);
    if (filter.status) query.status = filter.status;
    if (filter.search) {
      query.quotationNumber = { $regex: filter.search, $options: 'i' };
    }

    const [total, quotations] = await Promise.all([
      QuotationModel.countDocuments(query),
      QuotationModel.find(query)
        .populate('customerId', 'name code')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
    ]);

    return { quotations, total };
  }

  async update(id: string, data: Partial<IQuotation>, session?: ClientSession): Promise<IQuotation | null> {
    return QuotationModel.findByIdAndUpdate(
      new Types.ObjectId(id),
      { $set: data },
      { new: true, session }
    );
  }
}

