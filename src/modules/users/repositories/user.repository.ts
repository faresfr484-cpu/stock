import { ClientSession, Types } from 'mongoose';
import { UserModel, IUser } from '../models/user.model';
import { UserRole } from '../../../core/rbac/roles';

export interface UserFilter {
  departmentId?: string;
  role?: UserRole;
  isActive?: boolean;
  isDeleted?: boolean;
  search?: string;
}

export class UserRepository {
  async create(data: Partial<IUser>, session?: ClientSession): Promise<IUser> {
    const docs = await UserModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findById(id: string, session?: ClientSession): Promise<IUser | null> {
    return UserModel.findOne({ _id: id, isDeleted: false })
      .populate('departmentId', 'name code')
      .session(session || null);
  }

  // Pre-auth lookup: email is unique across the system, runs with bypassTenantContext
  async findByEmailGlobal(email: string): Promise<IUser | null> {
    return UserModel.findOne({ email: email.toLowerCase().trim(), isDeleted: false })
      .setOptions({ bypassTenantContext: true });
  }

  async findByEmail(email: string, session?: ClientSession): Promise<IUser | null> {
    return UserModel.findOne({ email: email.toLowerCase().trim(), isDeleted: false }).session(session || null);
  }

  async findAll(
    filter: UserFilter = {},
    skip: number = 0,
    limit: number = 20,
    sortBy: string = 'createdAt',
    sortOrder: 'asc' | 'desc' = 'desc'
  ): Promise<{ users: IUser[]; total: number }> {
    const query: Record<string, any> = {
      isDeleted: filter.isDeleted ?? false
    };

    if (filter.departmentId) query.departmentId = new Types.ObjectId(filter.departmentId);
    if (filter.role) query.role = filter.role;
    if (filter.isActive !== undefined) query.isActive = filter.isActive;
    if (filter.search) {
      query.$text = { $search: filter.search };
    }

    const sortOptions: Record<string, 1 | -1> = {
      [sortBy]: sortOrder === 'desc' ? -1 : 1
    };

    const [users, total] = await Promise.all([
      UserModel.find(query)
        .select('-passwordHash')
        .populate('departmentId', 'name code')
        .skip(skip)
        .limit(limit)
        .sort(sortOptions),
      UserModel.countDocuments(query)
    ]);

    return { users, total };
  }

  async update(id: string, updateData: Partial<IUser>, session?: ClientSession): Promise<IUser | null> {
    return UserModel.findOneAndUpdate(
      { _id: id, isDeleted: false },
      { $set: updateData },
      { new: true, session }
    ).select('-passwordHash');
  }

  async incrementFailedAttempts(user: IUser, maxAttempts: number = 5, lockoutDurationMs: number = 15 * 60 * 1000): Promise<IUser> {
    const attempts = user.failedLoginAttempts + 1;
    const update: Record<string, any> = { failedLoginAttempts: attempts };

    if (attempts >= maxAttempts) {
      update.lockoutUntil = new Date(Date.now() + lockoutDurationMs);
    }

    return UserModel.findByIdAndUpdate(
      user._id,
      { $set: update },
      { new: true }
    ).setOptions({ bypassTenantContext: true }) as unknown as IUser;
  }

  async resetFailedAttempts(userId: string): Promise<void> {
    await UserModel.findByIdAndUpdate(
      userId,
      {
        $set: {
          failedLoginAttempts: 0,
          lockoutUntil: null,
          lastLoginAt: new Date()
        }
      }
    ).setOptions({ bypassTenantContext: true });
  }

  async softDelete(id: string, session?: ClientSession): Promise<IUser | null> {
    return UserModel.findOneAndUpdate(
      { _id: id, isDeleted: false },
      { $set: { isDeleted: true, isActive: false } },
      { new: true, session }
    );
  }
}

