import { ClientSession, Types } from 'mongoose';
import { PurchaseRequestModel, IPurchaseRequest, PurchaseRequestStatus } from '../models/purchase-request.model';

export interface PurchaseRequestFilter {
  departmentId?: string;
  status?: PurchaseRequestStatus;
  requestedBy?: string;
}

export class PurchaseRequestRepository {
  async create(data: Partial<IPurchaseRequest>, session?: ClientSession): Promise<IPurchaseRequest> {
    const docs = await PurchaseRequestModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<IPurchaseRequest | null> {
    return PurchaseRequestModel.findById(new Types.ObjectId(id))
      .populate('departmentId', 'name code')
      .populate('requestedBy', 'firstName lastName email')
      .populate('approvedBy', 'firstName lastName email')
      .populate('items.productVariantId', 'name sku barcode')
      .session(session || null);
  }

  async findByRequestNumber(requestNumber: string): Promise<IPurchaseRequest | null> {
    return PurchaseRequestModel.findOne({ requestNumber: requestNumber.toUpperCase().trim() })
      .populate('departmentId', 'name code')
      .populate('requestedBy', 'firstName lastName email')
      .populate('items.productVariantId', 'name sku barcode');
  }

  async findAll(
    filter: PurchaseRequestFilter = {},
    skip: number = 0,
    limit: number = 20
  ): Promise<{ requests: IPurchaseRequest[]; total: number }> {
    const query: Record<string, any> = {};

    if (filter.departmentId) query.departmentId = new Types.ObjectId(filter.departmentId);
    if (filter.status) query.status = filter.status;
    if (filter.requestedBy) query.requestedBy = new Types.ObjectId(filter.requestedBy);

    const [requests, total] = await Promise.all([
      PurchaseRequestModel.find(query)
        .populate('departmentId', 'name code')
        .populate('requestedBy', 'firstName lastName email')
        .populate('items.productVariantId', 'name sku')
        .skip(skip)
        .limit(limit)
        .sort({ createdAt: -1 }),
      PurchaseRequestModel.countDocuments(query)
    ]);

    return { requests, total };
  }

  async update(id: string, data: Partial<IPurchaseRequest>, session?: ClientSession): Promise<IPurchaseRequest | null> {
    return PurchaseRequestModel.findByIdAndUpdate(
      new Types.ObjectId(id),
      { $set: data },
      { new: true, session, runValidators: true }
    );
  }
}

