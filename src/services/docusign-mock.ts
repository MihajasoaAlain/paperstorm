import CircuitBreaker from 'opossum';
import { logger } from '../utils/logger.js';
import { circuitBreakerState } from '../utils/metrics.js';

async function callDocuSignAPI(documentId: string): Promise<{ signed: boolean; envelopeId: string }> {
  // Simulate network latency (50-300ms)
  const latency = 50 + Math.random() * 250;
  await new Promise((resolve) => setTimeout(resolve, latency));

  // Simulate random failures (~15% failure rate)
  if (Math.random() < 0.15) {
    throw new Error(`DocuSign API error for document ${documentId}: Service temporarily unavailable`);
  }

  return {
    signed: true,
    envelopeId: `env_${Date.now()}_${documentId}`,
  };
}

const circuitBreakerOptions = {
  timeout: 3000,
  errorThresholdPercentage: 50,
  resetTimeout: 10000,
  rollingCountTimeout: 10000,
  rollingCountBuckets: 10,
  volumeThreshold: 5,
};

export const docuSignBreaker = new CircuitBreaker(callDocuSignAPI, circuitBreakerOptions);

docuSignBreaker.on('open', () => {
  logger.warn('DocuSign circuit breaker OPENED — too many failures');
  circuitBreakerState.set(1);
});

docuSignBreaker.on('halfOpen', () => {
  logger.info('DocuSign circuit breaker HALF-OPEN — testing recovery');
  circuitBreakerState.set(2);
});

docuSignBreaker.on('close', () => {
  logger.info('DocuSign circuit breaker CLOSED — service recovered');
  circuitBreakerState.set(0);
});

docuSignBreaker.fallback((documentId: string) => {
  logger.warn('DocuSign circuit breaker fallback triggered', { documentId });
  return { signed: false, envelopeId: `fallback_${documentId}` };
});

export async function signDocument(documentId: string) {
  return docuSignBreaker.fire(documentId);
}
