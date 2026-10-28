import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { authenticateJWT } from '../../../core/tenant/tenant-context.middleware';

const router = Router();
const controller = new AuthController();

// Public auth endpoints
router.post('/onboard', controller.onboard);
router.post('/login', controller.login);
router.post('/refresh', controller.refresh);

// Authenticated session endpoints
router.post('/logout', authenticateJWT, controller.logout);
router.post('/change-password', authenticateJWT, controller.changePassword);
router.get('/me', authenticateJWT, controller.getMe);

export const authRoutes = router;

