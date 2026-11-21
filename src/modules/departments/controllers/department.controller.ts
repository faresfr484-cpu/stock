import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { DepartmentService } from '../services/department.service';

const createDepartmentSchema = z.object({
  name: z.string().min(2).max(100),
  code: z.string().min(2).max(30).regex(/^[A-Z0-9_]+$/, 'Code must be alphanumeric with underscores'),
  description: z.string().max(500).optional(),
  managerUserId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid user ID format').optional()
});

const updateDepartmentSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  description: z.string().max(500).optional(),
  managerUserId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid user ID format').optional().nullable()
});

export class DepartmentController {
  constructor(private departmentService: DepartmentService = new DepartmentService()) {}

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validatedData = createDepartmentSchema.parse(req.body);
      const department = await this.departmentService.createDepartment(validatedData);
      res.status(201).json({ success: true, data: department });
    } catch (error) {
      next(error);
    }
  };

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const search = req.query.search as string | undefined;
      const sortBy = (req.query.sortBy as string) || 'name';
      const sortOrder = req.query.sortOrder === 'desc' ? 'desc' : 'asc';

      const result = await this.departmentService.listDepartments(
        { search },
        page,
        limit,
        sortBy,
        sortOrder
      );

      res.status(200).json({ success: true, data: result.departments, ...result });
    } catch (error) {
      next(error);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const department = await this.departmentService.getDepartmentById(id);
      res.status(200).json({ success: true, data: department });
    } catch (error) {
      next(error);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const validatedData = updateDepartmentSchema.parse(req.body);
      const department = await this.departmentService.updateDepartment(id, {
        name: validatedData.name,
        description: validatedData.description,
        managerUserId: validatedData.managerUserId === null ? undefined : validatedData.managerUserId
      });
      res.status(200).json({ success: true, data: department });
    } catch (error) {
      next(error);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      await this.departmentService.deleteDepartment(id);
      res.status(200).json({ success: true, message: 'Department successfully deleted' });
    } catch (error) {
      next(error);
    }
  };
}

