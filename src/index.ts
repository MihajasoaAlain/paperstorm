import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import swaggerUi from 'swagger-ui-express';
import { config } from './config/index.js';
import { logger } from './utils/logger.js';
import { documentRoutes } from './routes/documents.js';
import { healthRoutes } from './routes/health.js';
import { metricsRoutes } from './routes/metrics.js';
import { apiRateLimiter } from './middleware/rate-limiter.js';
import { errorHandler } from './middleware/error-handler.js';
import { setupGracefulShutdown } from './utils/graceful-shutdown.js';
import { seedUsers } from './utils/seed.js';
import { getDocumentQueue } from './services/queue.js';
import { swaggerDocument } from './swagger.js';

async function bootstrap() {
  // Connect to MongoDB
  logger.info('Connecting to MongoDB...', { uri: config.mongodb.uri.replace(/\/\/.*@/, '//<redacted>@') });
  await mongoose.connect(config.mongodb.uri);
  logger.info('MongoDB connected');

  // Seed users
  await seedUsers();

  // Create Express app
  const app = express();

  // Security middleware
  app.use(helmet());
  app.use(express.json({ limit: '1mb' }));

  // Rate limiting
  app.use('/api', apiRateLimiter);

  // API docs
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

  // Root route — redirect to Swagger docs
  app.get('/', (_req, res) => res.redirect('/api-docs'));

  // Routes
  app.use('/api/documents', documentRoutes);
  app.use('/health', healthRoutes);
  app.use('/metrics', metricsRoutes);
  app.use('/dashboard', (_req, res) => res.redirect('/metrics/dashboard'));

  // Error handler (must be last)
  app.use(errorHandler);

  // Start server
  const server = app.listen(config.port, () => {
    logger.info(`API server listening on port ${config.port}`, {
      env: config.nodeEnv,
      docs: `http://localhost:${config.port}/api-docs`,
    });
  });

  // Graceful shutdown
  const queue = getDocumentQueue();
  setupGracefulShutdown(server, [], [queue]);
}

bootstrap().catch((err) => {
  logger.error('Failed to start application', { error: err.message, stack: err.stack });
  process.exit(1);
});
