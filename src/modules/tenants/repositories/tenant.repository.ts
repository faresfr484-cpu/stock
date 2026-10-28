import { ClientSession } from 'mongoose';
import { TenantModel, ITenant, TenantPlan, TenantStatus, ITenantLimits } from '../models/tenant.model';

export class TenantRepository {
  async create(data: Partial<ITenant>, session?: ClientSession): Promise<ITenant> {
    const docs = await TenantModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<ITenant | null> {
    return TenantModel.findById(id).session(session || null);
  }

  async findByCode(code: string, session?: ClientSession): Promise<ITenant | null> {
    return TenantModel.findOne({ code: code.toLowerCase().trim() }).session(session || null);
  }

  async findAll(filter: Record<string, any> = {}, skip: number = 0, limit: number = 20): Promise<{ tenants: ITenant[]; total: number }> {
    const [tenants, total] = await Promise.all([
      TenantModel.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }),
      TenantModel.countDocuments(filter)
    ]);
    return { tenants, total };
  }

  async update(id: string, updateData: Record<string, any>, session?: ClientSession): Promise<ITenant | null> {
    return TenantModel.findByIdAndUpdate(id, { $set: updateData }, { new: true, session });
  }

  async updateStatus(id: string, status: TenantStatus): Promise<ITenant | null> {
    return TenantModel.findByIdAndUpdate(id, { $set: { status } }, { new: true });
  }

  async updatePlan(id: string, plan: TenantPlan, limits: ITenantLimits): Promise<ITenant | null> {
    return TenantModel.findByIdAndUpdate(id, { $set: { plan, limits } }, { new: true });
  }
}
