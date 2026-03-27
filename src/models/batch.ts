import mongoose, { Schema, Document } from 'mongoose';
import { BatchStatus } from '../types/index.js';

export interface IBatch extends Document {
  batchId: string;
  status: BatchStatus;
  totalDocuments: number;
  completedDocuments: number;
  failedDocuments: number;
  documents: string[];
  createdAt: Date;
  updatedAt: Date;
}

const batchSchema = new Schema<IBatch>(
  {
    batchId: { type: String, required: true, unique: true, index: true },
    status: {
      type: String,
      enum: Object.values(BatchStatus),
      default: BatchStatus.PENDING,
    },
    totalDocuments: { type: Number, required: true },
    completedDocuments: { type: Number, default: 0 },
    failedDocuments: { type: Number, default: 0 },
    documents: [{ type: String }],
  },
  { timestamps: true }
);

export const Batch = mongoose.model<IBatch>('Batch', batchSchema);
