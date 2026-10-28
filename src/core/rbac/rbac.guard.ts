import { Request, Response, NextFunction } from 'express';
import { UserRole } from './roles';
import { Permission } from './permissions';
import { ForbiddenError, UnauthorizedError } from '../errors/app-error';

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new UnauthorizedError('User authentication required');
    }

    if (req.user.role === UserRole.SUPER_ADMIN || req.user.role === UserRole.FACTORY_OWNER) {
      return next();
    }

    if (!allowedRoles.includes(req.user.role)) {
      throw new ForbiddenError(`Action requires one of the following roles: ${allowedRoles.join(', ')}`);
    }

    next();
  };
}

export function requirePermissions(...requiredPermissions: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new UnauthorizedError('User authentication required');
    }

    if (req.user.role === UserRole.SUPER_ADMIN || req.user.role === UserRole.FACTORY_OWNER) {
      return next();
    }

    const userPermissions = new Set(req.user.permissions || []);
    const hasAllPermissions = requiredPermissions.every(perm => userPermissions.has(perm));

    if (!hasAllPermissions) {
      throw new ForbiddenError(
        `Action requires the following permissions: ${requiredPermissions.join(', ')}`
      );
    }

    next();
  };
}

