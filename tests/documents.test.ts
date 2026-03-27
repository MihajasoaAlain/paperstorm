import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setupTestDB, teardownTestDB } from './setup.js';
import { renderPdfToBuffer } from '../src/services/template-cache.js';
import { User } from '../src/models/user.js';
import { DocumentModel } from '../src/models/document.js';
import { DocumentStatus } from '../src/types/index.js';

describe('PDF Generation', () => {
  beforeAll(async () => {
    await setupTestDB();
  });

  afterAll(async () => {
    await teardownTestDB();
  });

  it('should generate a valid PDF buffer', async () => {
    const userData = {
      firstName: 'Jean',
      lastName: 'Dupont',
      email: 'jean.dupont@example.fr',
      dateOfBirth: '1985-03-15',
      address: '42 Rue de la Paix',
      city: 'Paris',
      zipCode: '75001',
      phone: '+33123456789',
      socialSecurityNumber: '1850375001234',
      documentId: 'test-doc-001',
    };

    const buffer = await renderPdfToBuffer(userData);

    expect(buffer).toBeInstanceOf(Buffer);
    expect(buffer.length).toBeGreaterThan(0);
    // Check PDF magic bytes
    expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('should handle missing optional fields gracefully', async () => {
    const userData = {
      firstName: 'Marie',
      lastName: 'Martin',
      documentId: 'test-doc-002',
    };

    const buffer = await renderPdfToBuffer(userData);
    expect(buffer).toBeInstanceOf(Buffer);
    expect(buffer.length).toBeGreaterThan(0);
  });
});

describe('Document Model', () => {
  beforeAll(async () => {
    await setupTestDB();
  });

  afterAll(async () => {
    await teardownTestDB();
  });

  it('should create and retrieve a document', async () => {
    const doc = await DocumentModel.create({
      documentId: 'doc-test-001',
      batchId: 'batch-test-001',
      userId: 'user_00001',
      status: DocumentStatus.PENDING,
    });

    expect(doc.documentId).toBe('doc-test-001');
    expect(doc.status).toBe(DocumentStatus.PENDING);

    const found = await DocumentModel.findOne({ documentId: 'doc-test-001' });
    expect(found).not.toBeNull();
    expect(found!.batchId).toBe('batch-test-001');
  });

  it('should update document status', async () => {
    await DocumentModel.create({
      documentId: 'doc-test-002',
      batchId: 'batch-test-001',
      userId: 'user_00002',
      status: DocumentStatus.PENDING,
    });

    await DocumentModel.updateOne(
      { documentId: 'doc-test-002' },
      { status: DocumentStatus.COMPLETED }
    );

    const updated = await DocumentModel.findOne({ documentId: 'doc-test-002' });
    expect(updated!.status).toBe(DocumentStatus.COMPLETED);
  });
});

describe('User Model', () => {
  beforeAll(async () => {
    await setupTestDB();
  });

  afterAll(async () => {
    await teardownTestDB();
  });

  it('should create and find a user', async () => {
    await User.create({
      userId: 'user-test-001',
      firstName: 'Test',
      lastName: 'User',
      email: 'test@example.fr',
      dateOfBirth: '1990-01-01',
      address: '1 Rue Test',
      city: 'Paris',
      zipCode: '75001',
      phone: '+33100000000',
      socialSecurityNumber: '1900175001000',
    });

    const user = await User.findOne({ userId: 'user-test-001' });
    expect(user).not.toBeNull();
    expect(user!.firstName).toBe('Test');
  });
});
