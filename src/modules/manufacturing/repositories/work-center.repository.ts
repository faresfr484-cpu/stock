import { ClientSession, Types } from 'mongoose';
import { WorkCenterModel, IWorkCenter, WorkCenterStatus } from '../models/work-center.model';

export interface WorkCenterFilter {
  departmentId?: string;
  status?: WorkCenterStatus;
  search?: string;
}

export class WorkCenterRepository {
  async create(data: Partial<IWorkCenter>, session?: ClientSession): Promise<IWorkCenter> {
    const docs = await WorkCenterModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<IWorkCenter | null> {
    return WorkCenterModel.findById(new Types.ObjectId(id))
      .populate('departmentId', 'name code')
      .session(session || null);
  }

  async findByCode(code: string, session?: ClientSession): Promise<IWorkCenter | null> {
    return WorkCenterModel.findOne({ code: code.toUpperCase().trim() }).session(session || null);
  }

  async findAll(
    filter: WorkCenterFilter = {},
    skip: number = 0,
    limit: number = 20
  ): Promise<{ workCenters: IWorkCenter[]; total: number }> {
    const query: Record<string, any> = {};

    if (filter.departmentId) query.departmentId = new Types.ObjectId(filter.departmentId);
    if (filter.status) query.status = filter.status;
    if (filter.search) {
      query.$or = [
        { name: { $regex: filter.search, $options: 'i' } },
        { code: { $regex: filter.search, $options: 'i' } }
      ];
    }

    const [total, workCenters] = await Promise.all([
      WorkCenterModel.countDocuments(query),
      WorkCenterModel.find(query)
        .populate('departmentId', 'name code')
        .sort({ code: 1 })
        .skip(skip)
        .limit(limit)
    ]);

    return { workCenters, total };
  }

  async update(id: string, data: Partial<IWorkCenter>, session?: ClientSession): Promise<IWorkCenter | null> {
    return WorkCenterModel.findByIdAndUpdate(
      new Types.ObjectId(id),
      { $set: data },
      { new: true, session }
    );
  }
}

