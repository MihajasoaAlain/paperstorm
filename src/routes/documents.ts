import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { Batch } from '../models/batch.js';
import { DocumentModel } from '../models/document.js';
import { addBulkJobsToQueue } from '../services/queue.js';
import { streamPdfFromGridFS } from '../services/gridfs.js';
import { BatchStatus, DocumentStatus, PdfJobData } from '../types/index.js';
import { createCorrelatedLogger, logger } from '../utils/logger.js';
import { batchRateLimiter } from '../middleware/rate-limiter.js';
import { AppError } from '../middleware/error-handler.js';
import mongoose from 'mongoose';

const router = Router();

const batchRequestSchema = z.object({
  userIds: z
    .array(z.string().min(1))
    .min(1, 'At least one userId is required')
    .max(1000, 'Maximum 1000 userIds per batch'),
});

// POST /api/documents/batch
router.post('/batch', batchRateLimiter, async (req: Request, res: Response) => {
  const parseResult = batchRequestSchema.safeParse(req.body);
  if (!parseResult.success) {
    throw new AppError(400, parseResult.error.issues.map((e: { message: string }) => e.message).join(', '));
  }

  const { userIds } = parseResult.data;
  const batchId = uuidv4();
  const log = createCorrelatedLogger({ batchId });

  log.info('Creating batch', { totalDocuments: userIds.length });

  // Create document records
  const documents = userIds.map((userId) => ({
    documentId: uuidv4(),
    batchId,
    userId,
    status: DocumentStatus.PENDING,
  }));

  // Save batch and documents to MongoDB
  await Batch.create({
    batchId,
    status: BatchStatus.PENDING,
    totalDocuments: userIds.length,
    completedDocuments: 0,
    failedDocuments: 0,
    documents: documents.map((d) => d.documentId),
  });

  await DocumentModel.insertMany(documents);

  // Queue jobs
  const jobs: PdfJobData[] = documents.map((doc) => ({
    batchId,
    documentId: doc.documentId,
    userId: doc.userId,
  }));

  await addBulkJobsToQueue(jobs);

  // Update batch status to processing
  await Batch.updateOne({ batchId }, { status: BatchStatus.PROCESSING });

  log.info('Batch created and queued', { batchId, totalDocuments: userIds.length });

  res.status(202).json({
    batchId,
    status: BatchStatus.PROCESSING,
    totalDocuments: userIds.length,
    message: 'Batch processing started',
  });
});

// GET /api/documents/batch/:batchId
router.get('/batch/:batchId', async (req: Request, res: Response) => {
  const { batchId } = req.params;

  const batch = await Batch.findOne({ batchId }).lean();
  if (!batch) {
    throw new AppError(404, `Batch not found: ${batchId}`);
  }

  const documents = await DocumentModel.find({ batchId })
    .select('documentId userId status error createdAt updatedAt')
    .lean();

  const progress =
    batch.totalDocuments > 0
      ? Math.round(((batch.completedDocuments + batch.failedDocuments) / batch.totalDocuments) * 100)
      : 0;

  res.json({
    batchId: batch.batchId,
    status: batch.status,
    totalDocuments: batch.totalDocuments,
    completedDocuments: batch.completedDocuments,
    failedDocuments: batch.failedDocuments,
    progress: `${progress}%`,
    documents,
    createdAt: batch.createdAt,
    updatedAt: batch.updatedAt,
  });
});

// GET /api/documents/:documentId
router.get('/:documentId', async (req: Request, res: Response) => {
  const { documentId } = req.params;

  const doc = await DocumentModel.findOne({ documentId }).lean();
  if (!doc) {
    throw new AppError(404, `Document not found: ${documentId}`);
  }

  if (doc.status !== DocumentStatus.COMPLETED || !doc.gridfsFileId) {
    throw new AppError(400, `Document not ready. Current status: ${doc.status}`);
  }

  const downloadStream = await streamPdfFromGridFS(
    new mongoose.Types.ObjectId(doc.gridfsFileId)
  );

  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${documentId}.pdf"`,
  });

  downloadStream.pipe(res);
});

export { router as documentRoutes };
