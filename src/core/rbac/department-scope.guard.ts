import { Request, Response, NextFunction } from 'express';
import { UserRole } from './roles';
import { ForbiddenError, UnauthorizedError } from '../errors/app-error';
import { ErrorCode } from '../errors/error-codes';

export function enforceDepartmentScope(paramName: string = 'departmentId') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new UnauthorizedError('User authentication required');
    }

    // FactoryOwner and SuperAdmin can access any department in the tenant
    if (req.user.role === UserRole.SUPER_ADMIN || req.user.role === UserRole.FACTORY_OWNER) {
      return next();
    }

    const requestedDepartmentId = req.params[paramName] || req.body[paramName] || (req.query[paramName] as string);

    if (!requestedDepartmentId) {
      return next();
    }

    if (!req.user.departmentId || req.user.departmentId.toString() !== requestedDepartmentId.toString()) {
      throw new ForbiddenError(
        'You do not have permission to access resources outside your assigned department',
        ErrorCode.DEPARTMENT_ACCESS_DENIED
      );
    }

    next();
  };
}

