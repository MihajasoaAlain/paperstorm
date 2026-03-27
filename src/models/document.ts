import mongoose, { Schema, Document } from 'mongoose';
import { DocumentStatus } from '../types/index.js';

export interface IDocument extends Document {
  documentId: string;
  batchId: string;
  userId: string;
  status: DocumentStatus;
  error?: string;
  gridfsFileId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const documentSchema = new Schema<IDocument>(
  {
    documentId: { type: String, required: true, unique: true, index: true },
    batchId: { type: String, required: true, index: true },
    userId: { type: String, required: true },
    status: {
      type: String,
      enum: Object.values(DocumentStatus),
      default: DocumentStatus.PENDING,
    },
    error: { type: String },
    gridfsFileId: { type: Schema.Types.ObjectId },
  },
  { timestamps: true }
);

documentSchema.index({ batchId: 1, status: 1 });

export const DocumentModel = mongoose.model<IDocument>('Document', documentSchema);
