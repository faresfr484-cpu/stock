import { ClientSession, Types } from 'mongoose';
import { SalesInvoiceModel, ISalesInvoice, SalesInvoiceStatus } from '../models/sales-invoice.model';

export interface SalesInvoiceFilter {
  salesOrderId?: string;
  customerId?: string;
  status?: SalesInvoiceStatus;
  search?: string;
}

export class SalesInvoiceRepository {
  async create(data: Partial<ISalesInvoice>, session?: ClientSession): Promise<ISalesInvoice> {
    const docs = await SalesInvoiceModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<ISalesInvoice | null> {
    return SalesInvoiceModel.findById(new Types.ObjectId(id))
      .populate('salesOrderId', 'orderNumber status')
      .populate('customerId', 'name code email phone')
      .populate('items.productVariantId', 'name sku')
      .session(session || null);
  }

  async findAll(
    filter: SalesInvoiceFilter = {},
    skip: number = 0,
    limit: number = 20
  ): Promise<{ invoices: ISalesInvoice[]; total: number }> {
    const query: Record<string, any> = {};

    if (filter.salesOrderId) query.salesOrderId = new Types.ObjectId(filter.salesOrderId);
    if (filter.customerId) query.customerId = new Types.ObjectId(filter.customerId);
    if (filter.status) query.status = filter.status;
    if (filter.search) {
      query.invoiceNumber = { $regex: filter.search, $options: 'i' };
    }

    const [total, invoices] = await Promise.all([
      SalesInvoiceModel.countDocuments(query),
      SalesInvoiceModel.find(query)
        .populate('customerId', 'name code')
        .populate('salesOrderId', 'orderNumber')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
    ]);

    return { invoices, total };
  }

  async update(id: string, data: Partial<ISalesInvoice>, session?: ClientSession): Promise<ISalesInvoice | null> {
    return SalesInvoiceModel.findByIdAndUpdate(
      new Types.ObjectId(id),
      { $set: data },
      { new: true, session }
    );
  }
}

