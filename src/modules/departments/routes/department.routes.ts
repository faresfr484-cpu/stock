import { Router } from 'express';
import { DepartmentController } from '../controllers/department.controller';
import { authenticateJWT } from '../../../core/tenant/tenant-context.middleware';
import { requirePermissions } from '../../../core/rbac/rbac.guard';
import { Permission } from '../../../core/rbac/permissions';

const router = Router();
const controller = new DepartmentController();

router.use(authenticateJWT);

router.post('/', requirePermissions(Permission.DEPARTMENT_CREATE), controller.create);
router.get('/', requirePermissions(Permission.DEPARTMENT_READ), controller.list);
router.get('/:id', requirePermissions(Permission.DEPARTMENT_READ), controller.getById);
router.put('/:id', requirePermissions(Permission.DEPARTMENT_UPDATE), controller.update);
router.delete('/:id', requirePermissions(Permission.DEPARTMENT_DELETE), controller.delete);

export const departmentRoutes = router;

