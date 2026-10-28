import { Router } from 'express';
import { TenantController } from '../controllers/tenant.controller';
import { authenticateJWT } from '../../../core/tenant/tenant-context.middleware';
import { requireRoles } from '../../../core/rbac/rbac.guard';
import { UserRole } from '../../../core/rbac/roles';

const router = Router();
const controller = new TenantController();

// Tenant context routes (authenticated)
router.get('/current', authenticateJWT, controller.getCurrentTenant);
router.put('/current', authenticateJWT, requireRoles(UserRole.FACTORY_OWNER), controller.updateCurrentTenant);

// SuperAdmin platform routes
router.get('/', authenticateJWT, requireRoles(UserRole.SUPER_ADMIN), controller.listTenants);
router.get('/:id', authenticateJWT, requireRoles(UserRole.SUPER_ADMIN), controller.getTenantById);
router.patch('/:id/status', authenticateJWT, requireRoles(UserRole.SUPER_ADMIN), controller.updateStatus);
router.patch('/:id/plan', authenticateJWT, requireRoles(UserRole.SUPER_ADMIN), controller.updatePlan);

export const tenantRoutes = router;

