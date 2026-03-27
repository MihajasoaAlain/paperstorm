import http from 'http';

const API_BASE = process.env.API_URL || 'http://localhost:3000';
const BATCH_SIZE = parseInt(process.env.BATCH_SIZE || '1000', 10);
const POLL_INTERVAL_MS = 2000;

interface BenchmarkResult {
  batchSize: number;
  totalTimeMs: number;
  totalTimeSec: number;
  documentsPerSecond: number;
  completedDocuments: number;
  failedDocuments: number;
  pollSnapshots: { timeMs: number; completed: number; failed: number; progress: string }[];
  memoryUsage: { rss: number; heapUsed: number; heapTotal: number };
  cpuUsage: { user: number; system: number };
}

function httpRequest(
  url: string,
  options: { method?: string; body?: string; headers?: Record<string, string> } = {}
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        method: options.method || 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...options.headers,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => resolve({ status: res.statusCode || 0, body: data }));
      }
    );
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

async function runBenchmark(): Promise<BenchmarkResult> {
  const cpuStart = process.cpuUsage();
  const startTime = Date.now();
  const snapshots: BenchmarkResult['pollSnapshots'] = [];

  console.log(`\n=== BENCHMARK: ${BATCH_SIZE} documents ===\n`);

  // Generate userIds
  const userIds = Array.from({ length: BATCH_SIZE }, (_, i) => `user_${String(i + 1).padStart(5, '0')}`);

  // Create batch
  console.log('Creating batch...');
  const createRes = await httpRequest(`${API_BASE}/api/documents/batch`, {
    method: 'POST',
    body: JSON.stringify({ userIds }),
  });

  if (createRes.status !== 202) {
    throw new Error(`Batch creation failed: ${createRes.status} ${createRes.body}`);
  }

  const { batchId } = JSON.parse(createRes.body);
  console.log(`Batch created: ${batchId}`);

  // Poll for completion
  let completed = false;
  while (!completed) {
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));

    const statusRes = await httpRequest(`${API_BASE}/api/documents/batch/${batchId}`);
    const status = JSON.parse(statusRes.body);

    const elapsed = Date.now() - startTime;
    snapshots.push({
      timeMs: elapsed,
      completed: status.completedDocuments,
      failed: status.failedDocuments,
      progress: status.progress,
    });

    const docsProcessed = status.completedDocuments + status.failedDocuments;
    const rate = docsProcessed > 0 ? (docsProcessed / (elapsed / 1000)).toFixed(1) : '0';
    console.log(
      `[${(elapsed / 1000).toFixed(1)}s] ${status.progress} — ${status.completedDocuments} completed, ${status.failedDocuments} failed (${rate} docs/s)`
    );

    if (status.status === 'completed' || status.status === 'failed') {
      completed = true;

      const totalTimeMs = Date.now() - startTime;
      const cpuEnd = process.cpuUsage(cpuStart);
      const memUsage = process.memoryUsage();

      const result: BenchmarkResult = {
        batchSize: BATCH_SIZE,
        totalTimeMs,
        totalTimeSec: totalTimeMs / 1000,
        documentsPerSecond: parseFloat((status.completedDocuments / (totalTimeMs / 1000)).toFixed(2)),
        completedDocuments: status.completedDocuments,
        failedDocuments: status.failedDocuments,
        pollSnapshots: snapshots,
        memoryUsage: {
          rss: Math.round(memUsage.rss / 1024 / 1024),
          heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024),
          heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024),
        },
        cpuUsage: {
          user: Math.round(cpuEnd.user / 1000),
          system: Math.round(cpuEnd.system / 1000),
        },
      };

      return result;
    }
  }

  throw new Error('Benchmark loop exited unexpectedly');
}

function generateHtmlReport(result: BenchmarkResult): string {
  const labels = result.pollSnapshots.map((s) => (s.timeMs / 1000).toFixed(1));
  const completedData = result.pollSnapshots.map((s) => s.completed);
  const failedData = result.pollSnapshots.map((s) => s.failed);
  const rateData = result.pollSnapshots.map((s, i) => {
    const timeSec = s.timeMs / 1000;
    return timeSec > 0 ? parseFloat(((s.completed + s.failed) / timeSec).toFixed(1)) : 0;
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Benchmark Report — Document Generation Service</title>
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0f172a; color: #e2e8f0; padding: 2rem; }
    h1 { text-align: center; margin-bottom: 2rem; color: #38bdf8; font-size: 1.8rem; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem; margin-bottom: 2rem; }
    .card { background: #1e293b; border-radius: 12px; padding: 1.5rem; text-align: center; }
    .card .value { font-size: 2rem; font-weight: bold; color: #38bdf8; }
    .card .label { font-size: 0.85rem; color: #94a3b8; margin-top: 0.5rem; }
    .chart-container { background: #1e293b; border-radius: 12px; padding: 1.5rem; margin-bottom: 1.5rem; }
    .chart-container h2 { color: #38bdf8; margin-bottom: 1rem; font-size: 1.1rem; }
    canvas { max-height: 300px; }
    .footer { text-align: center; color: #64748b; margin-top: 2rem; font-size: 0.8rem; }
  </style>
</head>
<body>
  <h1>Benchmark Report</h1>

  <div class="grid">
    <div class="card">
      <div class="value">${result.batchSize}</div>
      <div class="label">Batch Size</div>
    </div>
    <div class="card">
      <div class="value">${result.totalTimeSec.toFixed(1)}s</div>
      <div class="label">Total Time</div>
    </div>
    <div class="card">
      <div class="value">${result.documentsPerSecond}</div>
      <div class="label">Docs / Second</div>
    </div>
    <div class="card">
      <div class="value">${result.completedDocuments}</div>
      <div class="label">Completed</div>
    </div>
    <div class="card">
      <div class="value">${result.failedDocuments}</div>
      <div class="label">Failed</div>
    </div>
    <div class="card">
      <div class="value">${result.memoryUsage.rss} MB</div>
      <div class="label">RSS Memory</div>
    </div>
    <div class="card">
      <div class="value">${result.memoryUsage.heapUsed} MB</div>
      <div class="label">Heap Used</div>
    </div>
    <div class="card">
      <div class="value">${result.cpuUsage.user} ms</div>
      <div class="label">CPU User Time</div>
    </div>
  </div>

  <div class="chart-container">
    <h2>Documents Completed Over Time</h2>
    <canvas id="progressChart"></canvas>
  </div>

  <div class="chart-container">
    <h2>Throughput (docs/sec)</h2>
    <canvas id="throughputChart"></canvas>
  </div>

  <script>
    const labels = ${JSON.stringify(labels)};

    new Chart(document.getElementById('progressChart'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          { label: 'Completed', data: ${JSON.stringify(completedData)}, borderColor: '#22c55e', backgroundColor: 'rgba(34,197,94,0.1)', fill: true, tension: 0.3 },
          { label: 'Failed', data: ${JSON.stringify(failedData)}, borderColor: '#ef4444', backgroundColor: 'rgba(239,68,68,0.1)', fill: true, tension: 0.3 },
        ],
      },
      options: {
        responsive: true,
        scales: {
          x: { title: { display: true, text: 'Time (s)', color: '#94a3b8' }, ticks: { color: '#94a3b8' }, grid: { color: '#334155' } },
          y: { title: { display: true, text: 'Documents', color: '#94a3b8' }, ticks: { color: '#94a3b8' }, grid: { color: '#334155' } },
        },
        plugins: { legend: { labels: { color: '#e2e8f0' } } },
      },
    });

    new Chart(document.getElementById('throughputChart'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          { label: 'Docs/sec', data: ${JSON.stringify(rateData)}, borderColor: '#38bdf8', backgroundColor: 'rgba(56,189,248,0.1)', fill: true, tension: 0.3 },
        ],
      },
      options: {
        responsive: true,
        scales: {
          x: { title: { display: true, text: 'Time (s)', color: '#94a3b8' }, ticks: { color: '#94a3b8' }, grid: { color: '#334155' } },
          y: { title: { display: true, text: 'Docs/sec', color: '#94a3b8' }, ticks: { color: '#94a3b8' }, grid: { color: '#334155' } },
        },
        plugins: { legend: { labels: { color: '#e2e8f0' } } },
      },
    });
  </script>

  <div class="footer">
    Generated on ${new Date().toISOString()} — Document Generation Service Benchmark
  </div>
</body>
</html>`;
}

async function main() {
  try {
    const result = await runBenchmark();

    console.log('\n=== RESULTS ===');
    console.log(`Total time:       ${result.totalTimeSec.toFixed(1)}s`);
    console.log(`Documents/sec:    ${result.documentsPerSecond}`);
    console.log(`Completed:        ${result.completedDocuments}`);
    console.log(`Failed:           ${result.failedDocuments}`);
    console.log(`Memory (RSS):     ${result.memoryUsage.rss} MB`);
    console.log(`Memory (Heap):    ${result.memoryUsage.heapUsed} / ${result.memoryUsage.heapTotal} MB`);
    console.log(`CPU (User):       ${result.cpuUsage.user} ms`);
    console.log(`CPU (System):     ${result.cpuUsage.system} ms`);

    // Generate HTML report
    const fs = await import('fs');
    const path = await import('path');
    const reportDir = path.resolve(__dirname, 'reports');
    if (!fs.existsSync(reportDir)) fs.mkdirSync(reportDir, { recursive: true });

    const reportPath = path.join(reportDir, `benchmark-${Date.now()}.html`);
    fs.writeFileSync(reportPath, generateHtmlReport(result));
    console.log(`\nHTML report saved to: ${reportPath}`);

    // Also save JSON results
    const jsonPath = path.join(reportDir, `benchmark-${Date.now()}.json`);
    fs.writeFileSync(jsonPath, JSON.stringify(result, null, 2));
    console.log(`JSON results saved to: ${jsonPath}`);
  } catch (error) {
    console.error('Benchmark failed:', error);
    process.exit(1);
  }
}

main();
