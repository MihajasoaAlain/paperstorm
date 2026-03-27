import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { getDocumentQueue, isUsingFallback } from '../services/queue.js';
import { HealthStatus } from '../types/index.js';
import { logger } from '../utils/logger.js';

const router = Router();
const startTime = Date.now();

router.get('/', async (_req: Request, res: Response) => {
  const checks = {
    mongodb: false,
    redis: false,
    queue: false,
  };

  // Check MongoDB
  try {
    checks.mongodb = mongoose.connection.readyState === 1;
  } catch {
    checks.mongodb = false;
  }

  // Check Redis / Queue
  try {
    if (isUsingFallback()) {
      checks.redis = false;
      checks.queue = true; // in-memory fallback is functional
    } else {
      const queue = getDocumentQueue();
      await queue.getJobCounts();
      checks.redis = true;
      checks.queue = true;
    }
  } catch {
    checks.redis = false;
    checks.queue = false;
  }

  const allHealthy = checks.mongodb && checks.redis && checks.queue;
  const partialHealthy = checks.mongodb || checks.redis || checks.queue;

  const health: HealthStatus = {
    status: allHealthy ? 'healthy' : partialHealthy ? 'degraded' : 'unhealthy',
    mongodb: checks.mongodb,
    redis: checks.redis,
    queue: checks.queue,
    uptime: Math.floor((Date.now() - startTime) / 1000),
    timestamp: new Date().toISOString(),
  };

  const statusCode = allHealthy ? 200 : partialHealthy ? 200 : 503;

  if (health.status !== 'healthy') {
    logger.warn('Health check degraded', health);
  }

  res.status(statusCode).json(health);
});

export { router as healthRoutes };
