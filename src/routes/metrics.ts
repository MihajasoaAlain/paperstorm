import { Router, Request, Response } from 'express';
import { register } from '../utils/metrics.js';
import { getDocumentQueue, isUsingFallback } from '../services/queue.js';
import { Batch } from '../models/batch.js';
import { DocumentModel } from '../models/document.js';
import { BatchStatus, DocumentStatus } from '../types/index.js';
import { queueSize } from '../utils/metrics.js';

const router = Router();

// GET /metrics — Prometheus format
router.get('/', async (_req: Request, res: Response) => {
  // Update queue size gauge before serving metrics
  try {
    if (!isUsingFallback()) {
      const queue = getDocumentQueue();
      const counts = await queue.getJobCounts();
      queueSize.set({ state: 'waiting' }, counts.waiting || 0);
      queueSize.set({ state: 'active' }, counts.active || 0);
      queueSize.set({ state: 'delayed' }, counts.delayed || 0);
      queueSize.set({ state: 'failed' }, counts.failed || 0);
      queueSize.set({ state: 'completed' }, counts.completed || 0);
    }
  } catch {
    // Metrics collection should not fail the endpoint
  }

  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

// GET /dashboard — Text-based dashboard
router.get('/dashboard', async (_req: Request, res: Response) => {
  let queueCounts = { waiting: 0, active: 0, delayed: 0, failed: 0, completed: 0 };

  try {
    if (!isUsingFallback()) {
      const queue = getDocumentQueue();
      const counts = await queue.getJobCounts();
      queueCounts = {
        waiting: counts.waiting || 0,
        active: counts.active || 0,
        delayed: counts.delayed || 0,
        failed: counts.failed || 0,
        completed: counts.completed || 0,
      };
    }
  } catch {
    // Continue with defaults
  }

  const [totalBatches, activeBatches, totalDocs, completedDocs, failedDocs] = await Promise.all([
    Batch.countDocuments(),
    Batch.countDocuments({ status: BatchStatus.PROCESSING }),
    DocumentModel.countDocuments(),
    DocumentModel.countDocuments({ status: DocumentStatus.COMPLETED }),
    DocumentModel.countDocuments({ status: DocumentStatus.FAILED }),
  ]);

  const successRate = totalDocs > 0 ? ((completedDocs / totalDocs) * 100).toFixed(1) : '0.0';

  const dashboard = `
╔══════════════════════════════════════════════════════════╗
║           DOCUMENT GENERATION SERVICE DASHBOARD          ║
╠══════════════════════════════════════════════════════════╣
║                                                          ║
║  📊 BATCHES                                              ║
║  ├─ Total:     ${String(totalBatches).padEnd(40)}║
║  └─ Active:    ${String(activeBatches).padEnd(40)}║
║                                                          ║
║  📄 DOCUMENTS                                            ║
║  ├─ Total:     ${String(totalDocs).padEnd(40)}║
║  ├─ Completed: ${String(completedDocs).padEnd(40)}║
║  ├─ Failed:    ${String(failedDocs).padEnd(40)}║
║  └─ Success:   ${(successRate + '%').padEnd(40)}║
║                                                          ║
║  📬 QUEUE                                                ║
║  ├─ Waiting:   ${String(queueCounts.waiting).padEnd(40)}║
║  ├─ Active:    ${String(queueCounts.active).padEnd(40)}║
║  ├─ Delayed:   ${String(queueCounts.delayed).padEnd(40)}║
║  ├─ Failed:    ${String(queueCounts.failed).padEnd(40)}║
║  └─ Completed: ${String(queueCounts.completed).padEnd(40)}║
║                                                          ║
║  🕐 Updated: ${new Date().toISOString().padEnd(43)}║
╚══════════════════════════════════════════════════════════╝
`;

  res.set('Content-Type', 'text/plain; charset=utf-8');
  res.send(dashboard);
});

export { router as metricsRoutes };
