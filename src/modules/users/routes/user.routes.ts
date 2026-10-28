import { Router } from 'express';
import { UserController } from '../controllers/user.controller';
import { authenticateJWT } from '../../../core/tenant/tenant-context.middleware';
import { requirePermissions } from '../../../core/rbac/rbac.guard';
import { Permission } from '../../../core/rbac/permissions';
import { checkPlanLimit } from '../../../core/tenant/tenant-subscription.guard';

const router = Router();
const controller = new UserController();

router.use(authenticateJWT);

router.post('/', requirePermissions(Permission.USER_CREATE), checkPlanLimit('users'), controller.create);
router.get('/', requirePermissions(Permission.USER_READ), controller.list);
router.get('/:id', requirePermissions(Permission.USER_READ), controller.getById);
router.put('/:id', requirePermissions(Permission.USER_UPDATE), controller.update);
router.patch('/:id/department', requirePermissions(Permission.USER_ASSIGN_DEPARTMENT), controller.assignDepartment);
router.delete('/:id', requirePermissions(Permission.USER_DELETE), controller.delete);

router.get('/:id/sessions', requirePermissions(Permission.USER_READ), controller.listSessions);
router.delete('/:id/sessions/:jti', requirePermissions(Permission.USER_UPDATE), controller.revokeSession);

export const userRoutes = router;

