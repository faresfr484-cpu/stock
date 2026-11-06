import { Router } from 'express';
import { ProductController } from '../controllers/product.controller';
import { authenticateJWT } from '../../../core/tenant/tenant-context.middleware';
import { requirePermissions } from '../../../core/rbac/rbac.guard';
import { Permission } from '../../../core/rbac/permissions';
import { checkPlanLimit } from '../../../core/tenant/tenant-subscription.guard';

const router = Router();
const controller = new ProductController();

router.use(authenticateJWT);

// Categories
router.post('/categories', requirePermissions(Permission.PRODUCT_CREATE), controller.createCategory);
router.get('/categories', requirePermissions(Permission.PRODUCT_READ), controller.listCategories);
router.get('/categories/:id', requirePermissions(Permission.PRODUCT_READ), controller.getCategoryById);

// UoM conversions
router.post('/uom-conversions', requirePermissions(Permission.PRODUCT_CREATE), controller.createUomConversion);
router.get('/uom-conversions', requirePermissions(Permission.PRODUCT_READ), controller.listUomConversions);
router.delete('/uom-conversions/:id', requirePermissions(Permission.PRODUCT_DELETE), controller.deleteUomConversion);

// Product Variants
router.post('/variants', requirePermissions(Permission.PRODUCT_CREATE), controller.createVariant);
router.get('/variants', requirePermissions(Permission.PRODUCT_READ), controller.listVariants);
router.get('/variants/:id', requirePermissions(Permission.PRODUCT_READ), controller.getVariantById);

// Products
router.post('/', requirePermissions(Permission.PRODUCT_CREATE), checkPlanLimit('products'), controller.createProduct);
router.get('/', requirePermissions(Permission.PRODUCT_READ), controller.listProducts);
router.get('/code/:code', requirePermissions(Permission.PRODUCT_READ), controller.getProductByCode);
router.get('/:id', requirePermissions(Permission.PRODUCT_READ), controller.getProductById);
router.put('/:id', requirePermissions(Permission.PRODUCT_UPDATE), controller.updateProduct);
router.delete('/:id', requirePermissions(Permission.PRODUCT_DELETE), controller.deleteProduct);

export const productRoutes = router;

