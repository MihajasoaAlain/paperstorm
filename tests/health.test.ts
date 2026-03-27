import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import { setupTestDB, teardownTestDB } from './setup.js';

function createHealthApp() {
  const app = express();

  app.get('/health', async (_req, res) => {
    const mongoOk = mongoose.connection.readyState === 1;

    res.status(mongoOk ? 200 : 503).json({
      status: mongoOk ? 'degraded' : 'unhealthy',
      mongodb: mongoOk,
      redis: false, // No Redis in test
      queue: false,
      uptime: 1,
      timestamp: new Date().toISOString(),
    });
  });

  return app;
}

describe('Health Check', () => {
  let app: express.Express;

  beforeAll(async () => {
    await setupTestDB();
    app = createHealthApp();
  });

  afterAll(async () => {
    await teardownTestDB();
  });

  it('should return health status', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.mongodb).toBe(true);
    expect(res.body.timestamp).toBeDefined();
    expect(res.body.uptime).toBeGreaterThanOrEqual(0);
  });

  it('should have correct response shape', async () => {
    const res = await request(app).get('/health');

    expect(res.body).toHaveProperty('status');
    expect(res.body).toHaveProperty('mongodb');
    expect(res.body).toHaveProperty('redis');
    expect(res.body).toHaveProperty('queue');
    expect(res.body).toHaveProperty('uptime');
    expect(res.body).toHaveProperty('timestamp');
  });
});
