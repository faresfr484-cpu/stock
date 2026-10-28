import { createApp } from './app';
import { env } from './config/env.config';
import { connectDatabase, disconnectDatabase } from './core/database/connection';
import { logger } from './core/logger/logger';

async function bootstrap() {
  try {
    await connectDatabase();

    const app = createApp();

    const server = app.listen(env.PORT, env.HOST, () => {
      logger.info(`StockMaster API successfully listening on http://${env.HOST}:${env.PORT}`);
      logger.info(`Swagger API documentation available at http://${env.HOST}:${env.PORT}/docs`);
      logger.info(`Health check available at http://${env.HOST}:${env.PORT}/health`);
    });

    const shutdown = async (signal: string) => {
      logger.info(`Received ${signal}. Gracefully shutting down StockMaster API...`);

      server.close(async () => {
        logger.info('HTTP server closed.');
        try {
          await disconnectDatabase();
          logger.info('Database connections closed cleanly. Process exiting.');
          process.exit(0);
        } catch (err) {
          logger.error({ err }, 'Error during database disconnection.');
          process.exit(1);
        }
      });

      // Force exit if graceful shutdown takes too long
      setTimeout(() => {
        logger.error('Forced shutdown: Timed out waiting for connections to close.');
        process.exit(1);
      }, 10000).unref();
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));

    process.on('unhandledRejection', (reason: unknown) => {
      logger.error({ reason }, 'Unhandled Promise Rejection detected in process');
    });

    process.on('uncaughtException', (error: Error) => {
      logger.error({ error }, 'Uncaught Exception detected in process');
      process.exit(1);
    });
  } catch (error) {
    logger.error({ error }, 'Fatal error during server bootstrap');
    process.exit(1);
  }
}

bootstrap();

