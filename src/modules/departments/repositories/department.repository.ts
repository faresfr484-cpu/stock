import { ClientSession, Types } from 'mongoose';
import { DepartmentModel, IDepartment, DEFAULT_DEPARTMENTS } from '../models/department.model';

export interface DepartmentFilter {
  isDeleted?: boolean;
  search?: string;
}

export class DepartmentRepository {
  async create(data: Partial<IDepartment>, session?: ClientSession): Promise<IDepartment> {
    const docs = await DepartmentModel.create([data], { session });
    return docs[0];
  }

  async createDefaultDepartments(tenantId: string, session?: ClientSession): Promise<IDepartment[]> {
    const departmentsToInsert = DEFAULT_DEPARTMENTS.map(dept => ({
      tenantId: new Types.ObjectId(tenantId),
      name: dept.name,
      code: dept.code,
      description: dept.description,
      isSystemDefault: true,
      isDeleted: false
    }));

    return DepartmentModel.create(departmentsToInsert, { session, ordered: true });
  }

  async findById(id: string, session?: ClientSession): Promise<IDepartment | null> {
    return DepartmentModel.findOne({ _id: id, isDeleted: false }).session(session || null);
  }

  async findByCode(code: string, session?: ClientSession): Promise<IDepartment | null> {
    return DepartmentModel.findOne({ code: code.toUpperCase().trim(), isDeleted: false }).session(session || null);
  }

  async findAll(
    filter: DepartmentFilter = {},
    skip: number = 0,
    limit: number = 20,
    sortBy: string = 'createdAt',
    sortOrder: 'asc' | 'desc' = 'asc'
  ): Promise<{ departments: IDepartment[]; total: number }> {
    const query: Record<string, any> = {
      isDeleted: filter.isDeleted ?? false
    };

    if (filter.search) {
      query.$text = { $search: filter.search };
    }

    const sortOptions: Record<string, 1 | -1> = {
      [sortBy]: sortOrder === 'desc' ? -1 : 1
    };

    const [departments, total] = await Promise.all([
      DepartmentModel.find(query).skip(skip).limit(limit).sort(sortOptions),
      DepartmentModel.countDocuments(query)
    ]);

    return { departments, total };
  }

  async update(id: string, updateData: Partial<IDepartment>, session?: ClientSession): Promise<IDepartment | null> {
    return DepartmentModel.findOneAndUpdate(
      { _id: id, isDeleted: false },
      { $set: updateData },
      { new: true, session }
    );
  }

  async softDelete(id: string, session?: ClientSession): Promise<IDepartment | null> {
    return DepartmentModel.findOneAndUpdate(
      { _id: id, isDeleted: false },
      { $set: { isDeleted: true } },
      { new: true, session }
    );
  }
}

