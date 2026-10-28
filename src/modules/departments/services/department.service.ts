import { ClientSession, Types } from 'mongoose';
import { DepartmentRepository, DepartmentFilter } from '../repositories/department.repository';
import { IDepartment } from '../models/department.model';
import { ConflictError, NotFoundError, BadRequestError } from '../../../core/errors/app-error';

export interface CreateDepartmentDTO {
  name: string;
  code: string;
  description?: string;
  managerUserId?: string;
}

export interface UpdateDepartmentDTO {
  name?: string;
  description?: string;
  managerUserId?: string;
}

export class DepartmentService {
  constructor(private departmentRepo: DepartmentRepository = new DepartmentRepository()) {}

  async createDepartment(dto: CreateDepartmentDTO, session?: ClientSession): Promise<IDepartment> {
    const existing = await this.departmentRepo.findByCode(dto.code, session);
    if (existing) {
      throw new ConflictError(`Department with code '${dto.code}' already exists`);
    }

    return this.departmentRepo.create(
      {
        name: dto.name,
        code: dto.code.toUpperCase().trim(),
        description: dto.description,
        managerUserId: dto.managerUserId ? new Types.ObjectId(dto.managerUserId) : undefined,
        isSystemDefault: false,
        isDeleted: false
      },
      session
    );
  }

  async getDepartmentById(id: string): Promise<IDepartment> {
    const dept = await this.departmentRepo.findById(id);
    if (!dept) {
      throw new NotFoundError(`Department with id '${id}' not found`);
    }
    return dept;
  }

  async listDepartments(
    filter: DepartmentFilter,
    page: number = 1,
    limit: number = 20,
    sortBy: string = 'name',
    sortOrder: 'asc' | 'desc' = 'asc'
  ): Promise<{ departments: IDepartment[]; total: number; page: number; totalPages: number }> {
    const skip = (page - 1) * limit;
    const { departments, total } = await this.departmentRepo.findAll(filter, skip, limit, sortBy, sortOrder);
    return {
      departments,
      total,
      page,
      totalPages: Math.ceil(total / limit)
    };
  }

  async updateDepartment(id: string, dto: UpdateDepartmentDTO): Promise<IDepartment> {
    const updateData: Partial<IDepartment> = {};
    if (dto.name) updateData.name = dto.name;
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.managerUserId !== undefined) {
      updateData.managerUserId = dto.managerUserId ? new Types.ObjectId(dto.managerUserId) : undefined;
    }

    const updated = await this.departmentRepo.update(id, updateData);
    if (!updated) {
      throw new NotFoundError(`Department with id '${id}' not found`);
    }
    return updated;
  }

  async deleteDepartment(id: string): Promise<void> {
    const dept = await this.departmentRepo.findById(id);
    if (!dept) {
      throw new NotFoundError(`Department with id '${id}' not found`);
    }

    if (dept.isSystemDefault) {
      throw new BadRequestError('Cannot delete system default factory departments');
    }

    await this.departmentRepo.softDelete(id);
  }

  async seedDefaultDepartments(tenantId: string, session?: ClientSession): Promise<IDepartment[]> {
    return this.departmentRepo.createDefaultDepartments(tenantId, session);
  }
}

