import { ClientSession, Types } from 'mongoose';
import { SupplierInvoiceModel, ISupplierInvoice, ThreeWayMatchStatus } from '../models/supplier-invoice.model';

export class SupplierInvoiceRepository {
  async create(data: Partial<ISupplierInvoice>, session?: ClientSession): Promise<ISupplierInvoice> {
    const docs = await SupplierInvoiceModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<ISupplierInvoice | null> {
    return SupplierInvoiceModel.findById(new Types.ObjectId(id))
      .populate('supplierId', 'name code email paymentTerms')
      .populate('purchaseOrderId', 'orderNumber status grandTotal')
      .populate('goodsReceiptId', 'receiptNumber receivedDate')
      .populate('items.productVariantId', 'name sku')
      .session(session || null);
  }

  async findBySystemInvoiceNumber(num: string): Promise<ISupplierInvoice | null> {
    return SupplierInvoiceModel.findOne({ systemInvoiceNumber: num.toUpperCase().trim() });
  }

  async findBySupplierInvoiceNumber(supplierId: string, invoiceNumber: string): Promise<ISupplierInvoice | null> {
    return SupplierInvoiceModel.findOne({
      supplierId: new Types.ObjectId(supplierId),
      invoiceNumber: invoiceNumber.trim()
    });
  }

  async findAll(
    filter: { supplierId?: string; purchaseOrderId?: string; matchStatus?: ThreeWayMatchStatus } = {},
    skip: number = 0,
    limit: number = 20
  ): Promise<{ invoices: ISupplierInvoice[]; total: number }> {
    const query: Record<string, any> = {};

    if (filter.supplierId) query.supplierId = new Types.ObjectId(filter.supplierId);
    if (filter.purchaseOrderId) query.purchaseOrderId = new Types.ObjectId(filter.purchaseOrderId);
    if (filter.matchStatus) query.matchStatus = filter.matchStatus;

    const [invoices, total] = await Promise.all([
      SupplierInvoiceModel.find(query)
        .populate('supplierId', 'name code')
        .populate('purchaseOrderId', 'orderNumber')
        .skip(skip)
        .limit(limit)
        .sort({ invoiceDate: -1 }),
      SupplierInvoiceModel.countDocuments(query)
    ]);

    return { invoices, total };
  }

  async update(id: string, data: Partial<ISupplierInvoice>, session?: ClientSession): Promise<ISupplierInvoice | null> {
    return SupplierInvoiceModel.findByIdAndUpdate(
      new Types.ObjectId(id),
      { $set: data },
      { new: true, session, runValidators: true }
    );
  }
}

