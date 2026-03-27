import mongoose from 'mongoose';
import { Readable } from 'stream';
import { logger } from '../utils/logger.js';

let gridFSBucket: mongoose.mongo.GridFSBucket | null = null;

export function getGridFSBucket(): mongoose.mongo.GridFSBucket {
  if (!gridFSBucket) {
    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('MongoDB connection not established');
    }
    gridFSBucket = new mongoose.mongo.GridFSBucket(db, {
      bucketName: 'documents',
    });
  }
  return gridFSBucket;
}

export async function storePdfInGridFS(
  documentId: string,
  pdfBuffer: Buffer
): Promise<mongoose.Types.ObjectId> {
  const bucket = getGridFSBucket();
  const readableStream = Readable.from(pdfBuffer);
  const uploadStream = bucket.openUploadStream(`${documentId}.pdf`, {
    contentType: 'application/pdf',
    metadata: { documentId },
  });

  return new Promise((resolve, reject) => {
    readableStream
      .pipe(uploadStream)
      .on('error', (error) => {
        logger.error('GridFS upload error', { documentId, error: error.message });
        reject(error);
      })
      .on('finish', () => {
        logger.debug('PDF stored in GridFS', { documentId, fileId: uploadStream.id.toString() });
        resolve(uploadStream.id);
      });
  });
}

export async function streamPdfFromGridFS(
  fileId: mongoose.Types.ObjectId
): Promise<mongoose.mongo.GridFSBucketReadStream> {
  const bucket = getGridFSBucket();
  return bucket.openDownloadStream(fileId);
}
