import { parentPort, workerData } from 'worker_threads';
import { renderPdfToBuffer } from './template-cache.js';

interface WorkerInput {
  userData: Record<string, string>;
  documentId: string;
}

async function generatePdf() {
  const { userData, documentId } = workerData as WorkerInput;

  try {
    const pdfBuffer = await renderPdfToBuffer({ ...userData, documentId });
    parentPort?.postMessage({ type: 'result', documentId, pdfBuffer });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    parentPort?.postMessage({ type: 'result', documentId, error: message });
  }
}

generatePdf();
