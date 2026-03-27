import { Worker as WorkerThread } from 'worker_threads';
import path from 'path';
import { User } from '../models/user.js';
import { DocumentModel } from '../models/document.js';
import { Batch } from '../models/batch.js';
import { storePdfInGridFS } from './gridfs.js';
import { signDocument } from './docusign-mock.js';
import { renderPdfToBuffer } from './template-cache.js';
import { DocumentStatus, BatchStatus, PdfJobData } from '../types/index.js';
import { createCorrelatedLogger } from '../utils/logger.js';
import {
  documentsGeneratedTotal,
  pdfGenerationDuration,
  batchProcessingDuration,
} from '../utils/metrics.js';
import { config } from '../config/index.js';

function generatePdfInWorkerThread(
  userData: Record<string, string>,
  documentId: string,
  timeoutMs: number
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const workerPath = path.resolve(__dirname, 'pdf-worker-thread.js');
    const worker = new WorkerThread(workerPath, {
      workerData: { userData, documentId },
    });

    const timer = setTimeout(() => {
      worker.terminate();
      reject(new Error(`PDF generation timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    worker.on('message', (msg) => {
      clearTimeout(timer);
      if (msg.error) {
        reject(new Error(msg.error));
      } else {
        resolve(Buffer.from(msg.pdfBuffer));
      }
    });

    worker.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    worker.on('exit', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`Worker thread exited with code ${code}`));
      }
    });
  });
}

export async function processDocument(job: PdfJobData): Promise<void> {
  const log = createCorrelatedLogger({
    batchId: job.batchId,
    documentId: job.documentId,
    userId: job.userId,
  });

  const startTime = Date.now();

  try {
    // Update document status to processing
    await DocumentModel.updateOne(
      { documentId: job.documentId },
      { status: DocumentStatus.PROCESSING }
    );

    // Fetch user data
    const user = await User.findOne({ userId: job.userId }).lean();
    if (!user) {
      throw new Error(`User not found: ${job.userId}`);
    }

    const userData: Record<string, string> = {
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      dateOfBirth: user.dateOfBirth,
      address: user.address,
      city: user.city,
      zipCode: user.zipCode,
      phone: user.phone,
      socialSecurityNumber: user.socialSecurityNumber,
      documentId: job.documentId,
    };

    // Generate PDF using worker thread with timeout
    let pdfBuffer: Buffer;
    try {
      pdfBuffer = await generatePdfInWorkerThread(
        userData,
        job.documentId,
        config.pdf.timeoutMs
      );
    } catch {
      // Fallback to main thread if worker thread fails
      log.warn('Worker thread failed, falling back to main thread generation');
      pdfBuffer = await renderPdfToBuffer(userData);
    }

    // Store PDF in GridFS
    const gridfsFileId = await storePdfInGridFS(job.documentId, pdfBuffer);

    // Call DocuSign (simulated, with circuit breaker)
    await signDocument(job.documentId);

    // Update document as completed
    await DocumentModel.updateOne(
      { documentId: job.documentId },
      {
        status: DocumentStatus.COMPLETED,
        gridfsFileId,
      }
    );

    // Update batch counters
    const batch = await Batch.findOneAndUpdate(
      { batchId: job.batchId },
      { $inc: { completedDocuments: 1 } },
      { new: true }
    );

    if (batch && batch.completedDocuments + batch.failedDocuments >= batch.totalDocuments) {
      const finalStatus =
        batch.failedDocuments === 0 ? BatchStatus.COMPLETED : BatchStatus.COMPLETED;
      await Batch.updateOne({ batchId: job.batchId }, { status: finalStatus });

      const duration = (Date.now() - startTime) / 1000;
      batchProcessingDuration.observe(duration);
    }

    documentsGeneratedTotal.inc({ status: 'success' });
    const duration = (Date.now() - startTime) / 1000;
    pdfGenerationDuration.observe(duration);

    log.info('Document generated successfully', { duration: `${duration}s` });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    log.error('Document generation failed', { error: message });

    await DocumentModel.updateOne(
      { documentId: job.documentId },
      { status: DocumentStatus.FAILED, error: message }
    );

    const batch = await Batch.findOneAndUpdate(
      { batchId: job.batchId },
      { $inc: { failedDocuments: 1 } },
      { new: true }
    );

    if (batch && batch.completedDocuments + batch.failedDocuments >= batch.totalDocuments) {
      await Batch.updateOne(
        { batchId: job.batchId },
        { status: batch.completedDocuments > 0 ? BatchStatus.COMPLETED : BatchStatus.FAILED }
      );
    }

    documentsGeneratedTotal.inc({ status: 'failure' });
    throw error;
  }
}
