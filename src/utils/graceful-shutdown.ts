import { Server } from 'http';
import mongoose from 'mongoose';
import { Queue, Worker } from 'bullmq';
import { logger } from './logger.js';

export function setupGracefulShutdown(
  server: Server | null,
  workers: Worker[],
  queues: Queue[]
): void {
  let isShuttingDown = false;

  const shutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    logger.info(`Received ${signal}. Starting graceful shutdown...`);

    // Stop accepting new connections
    if (server) {
      await new Promise<void>((resolve) => {
        server.close(() => {
          logger.info('HTTP server closed');
          resolve();
        });
      });
    }

    // Close workers (waits for current jobs to finish)
    for (const worker of workers) {
      logger.info('Closing worker...');
      await worker.close();
      logger.info('Worker closed');
    }

    // Close queues
    for (const queue of queues) {
      await queue.close();
      logger.info('Queue closed');
    }

    // Close MongoDB
    await mongoose.connection.close();
    logger.info('MongoDB connection closed');

    logger.info('Graceful shutdown complete');
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
