import { ClientSession, Types } from 'mongoose';
import { UserRepository, UserFilter } from '../repositories/user.repository';
import { UserSessionRepository } from '../repositories/user-session.repository';
import { DepartmentRepository } from '../../departments/repositories/department.repository';
import { IUser } from '../models/user.model';
import { IUserSession } from '../models/user-session.model';
import { UserRole } from '../../../core/rbac/roles';
import { Permission, ROLE_PERMISSIONS } from '../../../core/rbac/permissions';
import { hashPassword } from '../../../core/security/password.utils';
import { ConflictError, NotFoundError, BadRequestError } from '../../../core/errors/app-error';

export interface CreateUserDTO {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
  role: UserRole;
  departmentId?: string;
  assignedWarehouseIds?: string[];
  permissions?: Permission[];
}

export interface UpdateUserDTO {
  firstName?: string;
  lastName?: string;
  phone?: string;
  role?: UserRole;
  departmentId?: string | null;
  assignedWarehouseIds?: string[];
  permissions?: Permission[];
  isActive?: boolean;
}

export class UserService {
  constructor(
    private userRepo: UserRepository = new UserRepository(),
    private userSessionRepo: UserSessionRepository = new UserSessionRepository(),
    private departmentRepo: DepartmentRepository = new DepartmentRepository()
  ) {}

  async createUser(dto: CreateUserDTO, session?: ClientSession): Promise<IUser> {
    const existing = await this.userRepo.findByEmailGlobal(dto.email);
    if (existing) {
      throw new ConflictError(`User with email '${dto.email}' is already registered`);
    }

    if (dto.departmentId) {
      const dept = await this.departmentRepo.findById(dto.departmentId, session);
      if (!dept) {
        throw new NotFoundError(`Department with id '${dto.departmentId}' not found`);
      }
    }

    const passwordHash = await hashPassword(dto.password);
    const permissions = dto.permissions && dto.permissions.length > 0 ? dto.permissions : ROLE_PERMISSIONS[dto.role] || [];

    return this.userRepo.create(
      {
        email: dto.email.toLowerCase().trim(),
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone,
        role: dto.role,
        departmentId: dto.departmentId ? new Types.ObjectId(dto.departmentId) : undefined,
        assignedWarehouseIds: dto.assignedWarehouseIds?.map(id => new Types.ObjectId(id)) || [],
        permissions,
        isActive: true,
        failedLoginAttempts: 0,
        isDeleted: false
      },
      session
    );
  }

  async getUserById(id: string): Promise<IUser> {
    const user = await this.userRepo.findById(id);
    if (!user) {
      throw new NotFoundError(`User with id '${id}' not found`);
    }
    return user;
  }

  async listUsers(
    filter: UserFilter,
    page: number = 1,
    limit: number = 20,
    sortBy: string = 'createdAt',
    sortOrder: 'asc' | 'desc' = 'desc'
  ): Promise<{ users: IUser[]; total: number; page: number; totalPages: number }> {
    const skip = (page - 1) * limit;
    const { users, total } = await this.userRepo.findAll(filter, skip, limit, sortBy, sortOrder);
    return {
      users,
      total,
      page,
      totalPages: Math.ceil(total / limit)
    };
  }

  async updateUser(id: string, dto: UpdateUserDTO): Promise<IUser> {
    if (dto.departmentId) {
      const dept = await this.departmentRepo.findById(dto.departmentId);
      if (!dept) {
        throw new NotFoundError(`Department with id '${dto.departmentId}' not found`);
      }
    }

    const updateData: Partial<IUser> = {};
    if (dto.firstName) updateData.firstName = dto.firstName;
    if (dto.lastName) updateData.lastName = dto.lastName;
    if (dto.phone !== undefined) updateData.phone = dto.phone;
    if (dto.role) {
      updateData.role = dto.role;
      if (!dto.permissions) {
        updateData.permissions = ROLE_PERMISSIONS[dto.role];
      }
    }
    if (dto.departmentId !== undefined) {
      updateData.departmentId = dto.departmentId ? new Types.ObjectId(dto.departmentId) : undefined;
    }
    if (dto.assignedWarehouseIds) {
      updateData.assignedWarehouseIds = dto.assignedWarehouseIds.map(wId => new Types.ObjectId(wId));
    }
    if (dto.permissions) updateData.permissions = dto.permissions;
    if (dto.isActive !== undefined) updateData.isActive = dto.isActive;

    const updated = await this.userRepo.update(id, updateData);
    if (!updated) {
      throw new NotFoundError(`User with id '${id}' not found`);
    }
    return updated;
  }

  async assignDepartment(userId: string, departmentId: string): Promise<IUser> {
    const dept = await this.departmentRepo.findById(departmentId);
    if (!dept) {
      throw new NotFoundError(`Department with id '${departmentId}' not found`);
    }

    const updated = await this.userRepo.update(userId, {
      departmentId: new Types.ObjectId(departmentId)
    });

    if (!updated) {
      throw new NotFoundError(`User with id '${userId}' not found`);
    }
    return updated;
  }

  async deleteUser(id: string): Promise<void> {
    const user = await this.userRepo.findById(id);
    if (!user) {
      throw new NotFoundError(`User with id '${id}' not found`);
    }

    if (user.role === UserRole.FACTORY_OWNER) {
      throw new BadRequestError('Cannot delete Factory Owner account');
    }

    await this.userRepo.softDelete(id);
    await this.userSessionRepo.revokeAllByUserId(id);
  }

  async listActiveSessions(userId: string): Promise<IUserSession[]> {
    return this.userSessionRepo.listActiveByUserId(userId);
  }

  async revokeSession(jti: string): Promise<void> {
    await this.userSessionRepo.revoke(jti);
  }
}

