import { Request, Response } from 'express';
import { requireRoles, requirePermissions } from '../../src/core/rbac/rbac.guard';
import { UserRole } from '../../src/core/rbac/roles';
import { Permission, ROLE_PERMISSIONS } from '../../src/core/rbac/permissions';
import { ForbiddenError, UnauthorizedError } from '../../src/core/errors/app-error';

describe('RBAC Guards Unit Tests', () => {
  const mockRes = {} as Response;
  const mockNext = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('requireRoles', () => {
    it('throws UnauthorizedError if req.user is missing', () => {
      const req = {} as Request;
      const guard = requireRoles(UserRole.STOREKEEPER);
      expect(() => guard(req, mockRes, mockNext)).toThrow(UnauthorizedError);
    });

    it('allows FactoryOwner to bypass role restrictions', () => {
      const req = {
        user: { role: UserRole.FACTORY_OWNER, permissions: [] }
      } as unknown as Request;

      const guard = requireRoles(UserRole.STOREKEEPER);
      guard(req, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalledWith();
    });

    it('allows SuperAdmin to bypass role restrictions', () => {
      const req = {
        user: { role: UserRole.SUPER_ADMIN, permissions: [] }
      } as unknown as Request;

      const guard = requireRoles(UserRole.ACCOUNTANT);
      guard(req, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalledWith();
    });

    it('allows user with matching role', () => {
      const req = {
        user: { role: UserRole.STOREKEEPER, permissions: [] }
      } as unknown as Request;

      const guard = requireRoles(UserRole.STOREKEEPER, UserRole.DEPARTMENT_MANAGER);
      guard(req, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalledWith();
    });

    it('rejects user without matching role with ForbiddenError', () => {
      const req = {
        user: { role: UserRole.SALES_USER, permissions: [] }
      } as unknown as Request;

      const guard = requireRoles(UserRole.STOREKEEPER, UserRole.ACCOUNTANT);
      expect(() => guard(req, mockRes, mockNext)).toThrow(ForbiddenError);
    });
  });

  describe('requirePermissions', () => {
    it('allows user with all required permissions', () => {
      const req = {
        user: {
          role: UserRole.DEPARTMENT_MANAGER,
          permissions: [Permission.STOCK_READ, Permission.STOCK_RECEIVE]
        }
      } as unknown as Request;

      const guard = requirePermissions(Permission.STOCK_READ, Permission.STOCK_RECEIVE);
      guard(req, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalledWith();
    });

    it('rejects user missing at least one required permission', () => {
      const req = {
        user: {
          role: UserRole.STOREKEEPER,
          permissions: [Permission.STOCK_READ]
        }
      } as unknown as Request;

      const guard = requirePermissions(Permission.STOCK_READ, Permission.ACCOUNTING_MANAGE);
      expect(() => guard(req, mockRes, mockNext)).toThrow(ForbiddenError);
    });
  });

  describe('Role Permissions Mapping Integrity', () => {
    it('ensures SuperAdmin and FactoryOwner have all permissions', () => {
      const allPerms = Object.values(Permission);
      expect(ROLE_PERMISSIONS[UserRole.SUPER_ADMIN]).toEqual(allPerms);
      expect(ROLE_PERMISSIONS[UserRole.FACTORY_OWNER]).toEqual(allPerms);
    });

    it('ensures Storekeeper cannot delete users or manage accounting', () => {
      const storekeeperPerms = ROLE_PERMISSIONS[UserRole.STOREKEEPER];
      expect(storekeeperPerms).not.toContain(Permission.USER_DELETE);
      expect(storekeeperPerms).not.toContain(Permission.ACCOUNTING_MANAGE);
    });
  });
});

