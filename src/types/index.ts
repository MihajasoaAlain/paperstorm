export enum BatchStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
}

export enum DocumentStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
}

export interface BatchDocument {
  documentId: string;
  userId: string;
  status: DocumentStatus;
  error?: string;
  gridfsFileId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Batch {
  batchId: string;
  status: BatchStatus;
  totalDocuments: number;
  completedDocuments: number;
  failedDocuments: number;
  documents: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface UserData {
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  dateOfBirth: string;
  address: string;
  city: string;
  zipCode: string;
  phone: string;
  socialSecurityNumber: string;
}

export interface PdfJobData {
  batchId: string;
  documentId: string;
  userId: string;
}

export interface PdfWorkerMessage {
  type: 'result';
  documentId: string;
  pdfBuffer: Buffer;
  error?: string;
}

export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  mongodb: boolean;
  redis: boolean;
  queue: boolean;
  uptime: number;
  timestamp: string;
}
