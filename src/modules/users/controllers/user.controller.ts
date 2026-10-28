import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { UserService } from '../services/user.service';
import { UserRole } from '../../../core/rbac/roles';
import { Permission } from '../../../core/rbac/permissions';

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  firstName: z.string().min(1).max(50),
  lastName: z.string().min(1).max(50),
  phone: z.string().optional(),
  role: z.nativeEnum(UserRole),
  departmentId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid department ID').optional(),
  assignedWarehouseIds: z.array(z.string().regex(/^[0-9a-fA-F]{24}$/)).optional(),
  permissions: z.array(z.nativeEnum(Permission)).optional()
});

const updateUserSchema = z.object({
  firstName: z.string().min(1).max(50).optional(),
  lastName: z.string().min(1).max(50).optional(),
  phone: z.string().optional(),
  role: z.nativeEnum(UserRole).optional(),
  departmentId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid department ID').optional().nullable(),
  assignedWarehouseIds: z.array(z.string().regex(/^[0-9a-fA-F]{24}$/)).optional(),
  permissions: z.array(z.nativeEnum(Permission)).optional(),
  isActive: z.boolean().optional()
});

const assignDepartmentSchema = z.object({
  departmentId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid department ID')
});

export class UserController {
  constructor(private userService: UserService = new UserService()) {}

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validatedData = createUserSchema.parse(req.body);
      const user = await this.userService.createUser(validatedData);
      res.status(201).json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  };

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const departmentId = req.query.departmentId as string | undefined;
      const role = req.query.role as UserRole | undefined;
      const search = req.query.search as string | undefined;
      const isActive = req.query.isActive !== undefined ? req.query.isActive === 'true' : undefined;
      const sortBy = (req.query.sortBy as string) || 'createdAt';
      const sortOrder = req.query.sortOrder === 'asc' ? 'asc' : 'desc';

      const result = await this.userService.listUsers(
        { departmentId, role, search, isActive },
        page,
        limit,
        sortBy,
        sortOrder
      );

      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const user = await this.userService.getUserById(id);
      res.status(200).json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const validatedData = updateUserSchema.parse(req.body);
      const updated = await this.userService.updateUser(id, {
        ...validatedData,
        departmentId: validatedData.departmentId === null ? undefined : validatedData.departmentId
      });
      res.status(200).json({ success: true, data: updated });
    } catch (error) {
      next(error);
    }
  };

  assignDepartment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const { departmentId } = assignDepartmentSchema.parse(req.body);
      const updated = await this.userService.assignDepartment(id, departmentId);
      res.status(200).json({ success: true, data: updated });
    } catch (error) {
      next(error);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      await this.userService.deleteUser(id);
      res.status(200).json({ success: true, message: 'User deleted successfully' });
    } catch (error) {
      next(error);
    }
  };

  listSessions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const sessions = await this.userService.listActiveSessions(id);
      res.status(200).json({ success: true, data: sessions });
    } catch (error) {
      next(error);
    }
  };

  revokeSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { jti } = req.params;
      await this.userService.revokeSession(jti);
      res.status(200).json({ success: true, message: 'Session revoked successfully' });
    } catch (error) {
      next(error);
    }
  };
}

