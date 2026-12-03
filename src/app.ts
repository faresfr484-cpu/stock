import express, { Application, Request, Response } from 'express';
import path from 'path';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.config';
import { requestIdMiddleware } from './core/middleware/request-id.middleware';
import { errorHandler } from './core/middleware/error-handler.middleware';
import { globalRateLimiter, authRateLimiter } from './core/middleware/rate-limiter.middleware';
import { authRoutes } from './modules/auth/routes/auth.routes';
import { tenantRoutes } from './modules/tenants/routes/tenant.routes';
import { departmentRoutes } from './modules/departments/routes/department.routes';
import { userRoutes } from './modules/users/routes/user.routes';
import { productRoutes } from './modules/products/routes/product.routes';
import { warehouseRoutes } from './modules/warehouses/routes/warehouse.routes';
import { inventoryRoutes } from './modules/inventory/routes/inventory.routes';
import { barcodeRoutes } from './modules/barcode/routes/barcode.routes';
import { purchasingRoutes } from './modules/purchasing/routes/purchasing.routes';
import { salesRoutes } from './modules/sales/routes/sales.routes';
import { manufacturingRoutes } from './modules/manufacturing/routes/manufacturing.routes';
import swaggerDocument from './swagger/swagger.json';
import { NotFoundError } from './core/errors/app-error';

export function createApp(): Application {
  const app = express();

  // 1. Core Security & Request Parsing
  app.use(
    helmet({
      contentSecurityPolicy: false // Allows inline scripts for Swagger UI & HTML5 scanner
    })
  );
  app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));
  app.use(requestIdMiddleware);

  // 2. Rate Limiting
  if (env.NODE_ENV !== 'test') {
    app.use(globalRateLimiter);
  }

  // 3. Health & Status Probe
  app.get('/health', async (_req: Request, res: Response) => {
    const mongoStatus = mongoose.connection.readyState === 1 ? 'UP' : 'DOWN';
    const isHealthy = mongoStatus === 'UP';

    res.status(isHealthy ? 200 : 503).json({
      status: isHealthy ? 'healthy' : 'degraded',
      service: 'stockmaster-api',
      version: '1.0.0',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      dependencies: {
        mongodb: mongoStatus
      }
    });
  });

  // 4. API Documentation & Static HTML5 Barcode Scanner
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

  app.get('/scanner', (_req: Request, res: Response) => {
    res.sendFile(path.join(__dirname, 'modules/barcode/scanner.html'));
  });

  // 5. Mount API Routes
  const apiPrefix = env.API_PREFIX;

  if (env.NODE_ENV !== 'test') {
    app.use(`${apiPrefix}/auth/login`, authRateLimiter);
  }

  app.use(`${apiPrefix}/auth`, authRoutes);
  app.use(`${apiPrefix}/tenants`, tenantRoutes);
  app.use(`${apiPrefix}/departments`, departmentRoutes);
  app.use(`${apiPrefix}/users`, userRoutes);
  app.use(`${apiPrefix}/products`, productRoutes);
  app.use(`${apiPrefix}/warehouses`, warehouseRoutes);
  app.use(`${apiPrefix}/inventory`, inventoryRoutes);
  app.use(`${apiPrefix}/purchasing`, purchasingRoutes);
  app.use(`${apiPrefix}/sales`, salesRoutes);
  app.use(`${apiPrefix}/manufacturing`, manufacturingRoutes);
  app.use(`${apiPrefix}`, barcodeRoutes);

  // 6. 404 Handler
  app.use((req: Request, _res: Response, next) => {
    next(new NotFoundError(`Endpoint '${req.method} ${req.originalUrl}' not found`));
  });

  // 7. Global Centralized Error Handler
  app.use(errorHandler);

  return app;
}

