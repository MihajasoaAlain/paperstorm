import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import { setupTestDB, teardownTestDB, clearCollections } from './setup.js';
import { Batch } from '../src/models/batch.js';
import { DocumentModel } from '../src/models/document.js';
import { User } from '../src/models/user.js';
import { BatchStatus, DocumentStatus } from '../src/types/index.js';

// Create a minimal test app (no Redis/queue dependency)
function createTestApp() {
  const app = express();
  app.use(express.json());

  // Simplified batch POST endpoint for testing (without queue)
  app.post('/api/documents/batch', async (req, res) => {
    const { userIds } = req.body;

    if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ error: 'Invalid userIds' });
    }

    if (userIds.length > 1000) {
      return res.status(400).json({ error: 'Maximum 1000 userIds per batch' });
    }

    const batchId = `test-batch-${Date.now()}`;
    const documents = userIds.map((userId: string, i: number) => ({
      documentId: `test-doc-${Date.now()}-${i}`,
      batchId,
      userId,
      status: DocumentStatus.PENDING,
    }));

    await Batch.create({
      batchId,
      status: BatchStatus.PROCESSING,
      totalDocuments: userIds.length,
      completedDocuments: 0,
      failedDocuments: 0,
      documents: documents.map((d) => d.documentId),
    });

    await DocumentModel.insertMany(documents);

    res.status(202).json({
      batchId,
      status: BatchStatus.PROCESSING,
      totalDocuments: userIds.length,
      message: 'Batch processing started',
    });
  });

  // Batch status endpoint
  app.get('/api/documents/batch/:batchId', async (req, res) => {
    const batch = await Batch.findOne({ batchId: req.params.batchId }).lean();
    if (!batch) {
      return res.status(404).json({ error: 'Batch not found' });
    }

    const documents = await DocumentModel.find({ batchId: batch.batchId })
      .select('documentId userId status error')
      .lean();

    res.json({
      batchId: batch.batchId,
      status: batch.status,
      totalDocuments: batch.totalDocuments,
      completedDocuments: batch.completedDocuments,
      failedDocuments: batch.failedDocuments,
      documents,
    });
  });

  return app;
}

describe('Batch API', () => {
  let app: express.Express;

  beforeAll(async () => {
    await setupTestDB();
    app = createTestApp();

    // Seed some test users
    const users = Array.from({ length: 10 }, (_, i) => ({
      userId: `user_${String(i + 1).padStart(5, '0')}`,
      firstName: `First${i}`,
      lastName: `Last${i}`,
      email: `user${i}@test.fr`,
      dateOfBirth: '1990-01-01',
      address: '1 Rue Test',
      city: 'Paris',
      zipCode: '75001',
      phone: '+33123456789',
      socialSecurityNumber: '1234567890123',
    }));
    await User.insertMany(users);
  });

  afterAll(async () => {
    await teardownTestDB();
  });

  beforeEach(async () => {
    await Batch.deleteMany({});
    await DocumentModel.deleteMany({});
  });

  describe('POST /api/documents/batch', () => {
    it('should create a batch and return 202', async () => {
      const res = await request(app)
        .post('/api/documents/batch')
        .send({ userIds: ['user_00001', 'user_00002', 'user_00003'] });

      expect(res.status).toBe(202);
      expect(res.body.batchId).toBeDefined();
      expect(res.body.status).toBe('processing');
      expect(res.body.totalDocuments).toBe(3);
    });

    it('should reject empty userIds', async () => {
      const res = await request(app)
        .post('/api/documents/batch')
        .send({ userIds: [] });

      expect(res.status).toBe(400);
    });

    it('should reject missing userIds', async () => {
      const res = await request(app)
        .post('/api/documents/batch')
        .send({});

      expect(res.status).toBe(400);
    });

    it('should create correct number of documents in DB', async () => {
      const userIds = ['user_00001', 'user_00002', 'user_00003', 'user_00004', 'user_00005'];
      const res = await request(app)
        .post('/api/documents/batch')
        .send({ userIds });

      const docs = await DocumentModel.find({ batchId: res.body.batchId });
      expect(docs.length).toBe(5);
      docs.forEach((doc) => {
        expect(doc.status).toBe(DocumentStatus.PENDING);
      });
    });
  });

  describe('GET /api/documents/batch/:batchId', () => {
    it('should return batch status', async () => {
      // Create a batch first
      const createRes = await request(app)
        .post('/api/documents/batch')
        .send({ userIds: ['user_00001', 'user_00002'] });

      const { batchId } = createRes.body;

      const res = await request(app).get(`/api/documents/batch/${batchId}`);

      expect(res.status).toBe(200);
      expect(res.body.batchId).toBe(batchId);
      expect(res.body.totalDocuments).toBe(2);
      expect(res.body.documents).toHaveLength(2);
    });

    it('should return 404 for non-existent batch', async () => {
      const res = await request(app).get('/api/documents/batch/non-existent-id');
      expect(res.status).toBe(404);
    });
  });
});
