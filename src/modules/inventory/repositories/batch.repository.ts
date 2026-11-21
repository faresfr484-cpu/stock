import { ClientSession, Types } from 'mongoose';
import { BatchModel, IBatch } from '../models/batch.model';

export class BatchRepository {
  async create(data: Partial<IBatch>, session?: ClientSession): Promise<IBatch> {
    const [batch] = await BatchModel.create([data], { session });
    return batch;
  }

  async findById(id: string): Promise<IBatch | null> {
    return BatchModel.findById(new Types.ObjectId(id));
  }

  async findByBatchNumber(variantId: string, batchNumber: string, session?: ClientSession): Promise<IBatch | null> {
    const q = BatchModel.findOne({
      productVariantId: new Types.ObjectId(variantId),
      batchNumber: batchNumber.toUpperCase()
    });
    if (session) q.session(session);
    return q;
  }

  async findByProductFEFO(variantId: string): Promise<IBatch[]> {
    return BatchModel.find({
      productVariantId: new Types.ObjectId(variantId),
      isQuarantined: false
    }).sort({ expiryDate: 1 });
  }

  async update(id: string, data: Partial<IBatch>): Promise<IBatch | null> {
    return BatchModel.findByIdAndUpdate(new Types.ObjectId(id), { $set: data }, { new: true });
  }

  async list(
    filters: { variantId?: string; isQuarantined?: boolean },
    page: number = 1,
    limit: number = 20
  ): Promise<{ data: IBatch[]; total: number; page: number; limit: number }> {
    const query: Record<string, any> = {};

    if (filters.variantId) {
      query.productVariantId = new Types.ObjectId(filters.variantId);
    }
    if (typeof filters.isQuarantined === 'boolean') {
      query.isQuarantined = filters.isQuarantined;
    }

    const skip = (page - 1) * limit;
    const [total, data] = await Promise.all([
      BatchModel.countDocuments(query),
      BatchModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit)
    ]);

    return { data, total, page, limit };
  }

  async quarantine(id: string, reason: string): Promise<IBatch | null> {
    return BatchModel.findByIdAndUpdate(
      new Types.ObjectId(id),
      { $set: { isQuarantined: true, quarantineReason: reason } },
      { new: true }
    );
  }
}
