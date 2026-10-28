import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, TokenPayload } from '../security/jwt.utils';
import { tenantStorage, TenantContext } from './tenant-context';
import { UnauthorizedError } from '../errors/app-error';
import { UserRole } from '../rbac/roles';
import { Permission } from '../rbac/permissions';

declare global {
  namespace Express {
    interface Request {
      user?: {
        userId: string;
        tenantId: string;
        role: UserRole;
        departmentId?: string;
        permissions: Permission[];
      };
      tenantId?: string;
    }
  }
}

export const authenticateJWT = (req: Request, _res: Response, next: NextFunction): void => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new UnauthorizedError('Missing or malformed Authorization header');
  }

  const token = authHeader.split(' ')[1];
  const payload: TokenPayload = verifyAccessToken(token);

  req.user = {
    userId: payload.userId,
    tenantId: payload.tenantId,
    role: payload.role,
    departmentId: payload.departmentId,
    permissions: payload.permissions || []
  };
  req.tenantId = payload.tenantId;

  // Mount AsyncLocalStorage tenant context for all downstream handlers & Mongoose plugins
  const context: TenantContext = {
    tenantId: payload.tenantId,
    userId: payload.userId,
    role: payload.role,
    departmentId: payload.departmentId,
    permissions: payload.permissions
  };

  tenantStorage.run(context, () => {
    next();
  });
};

