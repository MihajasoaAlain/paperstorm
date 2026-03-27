import { Queue, QueueEvents } from 'bullmq';
import IORedis from 'ioredis';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { PdfJobData } from '../types/index.js';

let connection: IORedis | null = null;
let documentQueue: Queue<PdfJobData> | null = null;
let queueEvents: QueueEvents | null = null;
let useInMemoryFallback = false;
const inMemoryQueue: PdfJobData[] = [];

function getRedisConnection(): IORedis {
  if (!connection) {
    connection = new IORedis({
      host: config.redis.host,
      port: config.redis.port,
      maxRetriesPerRequest: null,
      retryStrategy(times: number) {
        if (times > 3) {
          logger.error('Redis connection failed after 3 retries, switching to in-memory fallback');
          useInMemoryFallback = true;
          return null;
        }
        return Math.min(times * 200, 2000);
      },
    });

    connection.on('error', (err) => {
      logger.error('Redis connection error', { error: err.message });
    });

    connection.on('connect', () => {
      logger.info('Redis connected');
      useInMemoryFallback = false;
    });
  }
  return connection;
}

export function getDocumentQueue(): Queue<PdfJobData> {
  if (!documentQueue) {
    const conn = getRedisConnection();
    documentQueue = new Queue<PdfJobData>('document-generation', {
      connection: conn,
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
        removeOnComplete: { count: 1000 },
        removeOnFail: { count: 5000 },
      },
    });
  }
  return documentQueue;
}

export function getQueueEvents(): QueueEvents {
  if (!queueEvents) {
    const conn = getRedisConnection();
    queueEvents = new QueueEvents('document-generation', { connection: conn });
  }
  return queueEvents;
}

export function isUsingFallback(): boolean {
  return useInMemoryFallback;
}

export function getInMemoryQueue(): PdfJobData[] {
  return inMemoryQueue;
}

export async function addJobToQueue(job: PdfJobData): Promise<void> {
  if (useInMemoryFallback) {
    inMemoryQueue.push(job);
    logger.warn('Job added to in-memory fallback queue', { documentId: job.documentId });
    return;
  }

  const queue = getDocumentQueue();
  await queue.add('generate-pdf', job, {
    jobId: job.documentId,
  });
}

export async function addBulkJobsToQueue(jobs: PdfJobData[]): Promise<void> {
  if (useInMemoryFallback) {
    inMemoryQueue.push(...jobs);
    logger.warn(`${jobs.length} jobs added to in-memory fallback queue`);
    return;
  }

  const queue = getDocumentQueue();
  const bulkJobs = jobs.map((job) => ({
    name: 'generate-pdf',
    data: job,
    opts: { jobId: job.documentId },
  }));

  await queue.addBulk(bulkJobs);
}

export { connection as redisConnection };
