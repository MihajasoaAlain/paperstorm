import client from 'prom-client';

const register = new client.Registry();

client.collectDefaultMetrics({ register });

export const documentsGeneratedTotal = new client.Counter({
  name: 'documents_generated_total',
  help: 'Total number of documents generated',
  labelNames: ['status'] as const,
  registers: [register],
});

export const batchProcessingDuration = new client.Histogram({
  name: 'batch_processing_duration_seconds',
  help: 'Duration of batch processing in seconds',
  buckets: [1, 5, 10, 30, 60, 120, 300, 600],
  registers: [register],
});

export const queueSize = new client.Gauge({
  name: 'queue_size',
  help: 'Current number of jobs in the queue',
  labelNames: ['state'] as const,
  registers: [register],
});

export const pdfGenerationDuration = new client.Histogram({
  name: 'pdf_generation_duration_seconds',
  help: 'Duration of individual PDF generation in seconds',
  buckets: [0.1, 0.5, 1, 2, 3, 5],
  registers: [register],
});

export const circuitBreakerState = new client.Gauge({
  name: 'circuit_breaker_state',
  help: 'Circuit breaker state (0=closed, 1=open, 2=half-open)',
  registers: [register],
});

export { register };
