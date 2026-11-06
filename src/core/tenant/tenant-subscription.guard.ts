import { Request, Response, NextFunction } from 'express';
import { TenantModel } from '../../modules/tenants/models/tenant.model';
import { PlanLimitExceededError, NotFoundError } from '../errors/app-error';
import { UserModel } from '../../modules/users/models/user.model';
import { WarehouseModel } from '../../modules/warehouses/models/warehouse.model';
import { ProductModel } from '../../modules/products/models/product.model';

export type LimitResource = 'users' | 'warehouses' | 'products';

export function checkPlanLimit(resource: LimitResource) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const tenantId = req.user?.tenantId;
      if (!tenantId) {
        return next();
      }

      const tenant = await TenantModel.findById(tenantId);
      if (!tenant) {
        throw new NotFoundError('Tenant not found');
      }

      if (resource === 'users') {
        const count = await UserModel.countDocuments({ tenantId, isDeleted: false });
        if (count >= tenant.limits.maxUsers) {
          throw new PlanLimitExceededError(
            `User limit reached (${count}/${tenant.limits.maxUsers}) for plan '${tenant.plan}'. Upgrade plan to add more users.`
          );
        }
      }

      if (resource === 'warehouses') {
        const count = await WarehouseModel.countDocuments({ tenantId, isDeleted: false });
        if (count >= tenant.limits.maxWarehouses) {
          throw new PlanLimitExceededError(
            `Warehouse limit reached (${count}/${tenant.limits.maxWarehouses}) for plan '${tenant.plan}'. Upgrade plan to add more warehouses.`
          );
        }
      }

      if (resource === 'products') {
        const count = await ProductModel.countDocuments({ tenantId, isDeleted: false });
        if (count >= tenant.limits.maxProducts) {
          throw new PlanLimitExceededError(
            `Product limit reached (${count}/${tenant.limits.maxProducts}) for plan '${tenant.plan}'. Upgrade plan to add more products.`
          );
        }
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

