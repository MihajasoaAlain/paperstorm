import { Worker } from 'bullmq';
import IORedis from 'ioredis';
import mongoose from 'mongoose';
import { config } from './config/index.js';
import { logger } from './utils/logger.js';
import { processDocument } from './services/pdf-generator.js';
import { setupGracefulShutdown } from './utils/graceful-shutdown.js';
import { PdfJobData } from './types/index.js';
import { seedUsers } from './utils/seed.js';

async function startWorker() {
  // Connect to MongoDB
  logger.info('Worker connecting to MongoDB...');
  await mongoose.connect(config.mongodb.uri);
  logger.info('Worker MongoDB connected');

  // Seed users (ensure they exist)
  await seedUsers();

  // Create Redis connection for worker
  const connection = new IORedis({
    host: config.redis.host,
    port: config.redis.port,
    maxRetriesPerRequest: null,
  });

  // Create worker
  const worker = new Worker<PdfJobData>(
    'document-generation',
    async (job) => {
      logger.info('Processing job', {
        jobId: job.id,
        documentId: job.data.documentId,
        batchId: job.data.batchId,
        attempt: job.attemptsMade + 1,
      });

      await processDocument(job.data);
    },
    {
      connection,
      concurrency: config.queue.concurrency,
      limiter: {
        max: config.queue.concurrency * 2,
        duration: 1000,
      },
    }
  );

  worker.on('completed', (job) => {
    logger.info('Job completed', {
      jobId: job.id,
      documentId: job.data.documentId,
    });
  });

  worker.on('failed', (job, err) => {
    logger.error('Job failed', {
      jobId: job?.id,
      documentId: job?.data.documentId,
      error: err.message,
      attempt: job?.attemptsMade,
    });
  });

  worker.on('error', (err) => {
    logger.error('Worker error', { error: err.message });
  });

  logger.info(`Worker started with concurrency ${config.queue.concurrency}`);

  // Graceful shutdown
  setupGracefulShutdown(null, [worker], []);
}

startWorker().catch((err) => {
  logger.error('Failed to start worker', { error: err.message, stack: err.stack });
  process.exit(1);
});
