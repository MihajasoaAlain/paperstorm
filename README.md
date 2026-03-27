# Document Generation Service

High-performance batch document generation service (CERFA / conventions) built with Node.js/TypeScript. Capable of processing 1000+ documents in parallel with resilience, monitoring, and observability.

## Architecture

```
                                    +------------------+
                                    |   API Server     |
                                    |   (Express)      |
                                    |                  |
        Client ──── POST /batch ──> | - Validation     |
                                    | - Rate Limiting  |
                                    | - Batch Creation |
                                    +--------+---------+
                                             |
                                    +--------v---------+
                                    |     BullMQ       |
                                    |     Queue        |
                                    |     (Redis)      |
                                    +--------+---------+
                                             |
                              +--------------+--------------+
                              |              |              |
                       +------v------+ +-----v------+ +----v-------+
                       |  Worker 1   | | Worker 2   | | Worker N   |
                       |             | |            | |            |
                       | - Fetch User| | - PDF Gen  | | - DocuSign |
                       | - PDF Gen   | | - GridFS   | | - Retry    |
                       | - GridFS    | | - Metrics  | | - Metrics  |
                       +------+------+ +-----+------+ +----+-------+
                              |              |              |
                       +------v--------------v--------------v------+
                       |              MongoDB                      |
                       |  - batches collection                     |
                       |  - documents collection                   |
                       |  - documents.files / documents.chunks     |
                       |    (GridFS for PDF storage)               |
                       +-------------------------------------------+
```

### Sequence Diagram — Batch Processing

```
Client          API Server        Redis/BullMQ       Worker            MongoDB        DocuSign
  |                 |                  |                |                  |              |
  |-- POST /batch ->|                  |                |                  |              |
  |                 |-- Create batch --|----------------|----------------->|              |
  |                 |-- Add jobs ----->|                |                  |              |
  |<-- 202 batch ---|                  |                |                  |              |
  |                 |                  |-- Dequeue ---->|                  |              |
  |                 |                  |                |-- Fetch user --->|              |
  |                 |                  |                |<-- user data ----|              |
  |                 |                  |                |                  |              |
  |                 |                  |                |-- Generate PDF   |              |
  |                 |                  |                |   (worker thread)|              |
  |                 |                  |                |                  |              |
  |                 |                  |                |-- Store GridFS ->|              |
  |                 |                  |                |-- Sign --------->|------------->|
  |                 |                  |                |<-- signed -------|<-------------|
  |                 |                  |                |-- Update doc --->|              |
  |                 |                  |                |-- Update batch ->|              |
  |                 |                  |                |                  |              |
  |-- GET /batch/:id|-----------------|----------------|----------------->|              |
  |<-- status ------|                  |                |                  |              |
  |                 |                  |                |                  |              |
  |-- GET /doc/:id->|                  |                |                  |              |
  |<-- PDF stream --|----------------------------------|---- GridFS ----->|              |
```

## Technical Choices

### Why BullMQ (Redis-backed queue)?
- **Reliable job processing**: Supports retries with exponential backoff, job prioritization, and rate limiting
- **Concurrency control**: Configurable parallelism per worker, prevents resource exhaustion
- **Persistence**: Jobs survive server restarts via Redis persistence
- **Observability**: Built-in job lifecycle events, completion/failure tracking
- **Scalability**: Multiple workers can consume from the same queue across different machines

### Why MongoDB GridFS for PDF storage?
- **No file system dependency**: PDFs are stored inside MongoDB, making the service stateless and easily deployable
- **Streaming**: GridFS supports streaming reads/writes, avoiding loading entire files into memory
- **Metadata**: Files are stored with metadata (documentId, contentType) for easy querying
- **Scalability**: Benefits from MongoDB's replication and sharding
- **Simplicity**: No need for an external storage service (S3, etc.) for this use case

### Why Worker Threads for PDF generation?
- **CPU isolation**: PDF generation is CPU-intensive; worker threads prevent blocking the event loop
- **Parallelism**: True parallel execution on multi-core systems
- **Fallback**: If a worker thread fails, the system falls back to main-thread generation

### Why Opossum for Circuit Breaker?
- **Mature**: Well-tested Node.js circuit breaker implementation
- **Configurable**: Thresholds, timeouts, and fallback strategies
- **Observable**: Events for state changes (open/close/half-open)

## Getting Started

### Prerequisites
- Docker & Docker Compose

### Quick Start

```bash
# Clone and start all services
docker-compose up --build

# The API will be available at http://localhost:3000
# Swagger docs at http://localhost:3000/api-docs
```

### Development (without Docker)

```bash
# Prerequisites: Node.js 22+, MongoDB, Redis running locally

# Install dependencies
npm install

# Seed the database with fake users
npm run seed

# Start API server (dev mode)
npm run dev

# Start worker (in another terminal)
npm run dev:worker
```

## API Endpoints

### Create Batch
```bash
curl -X POST http://localhost:3000/api/documents/batch \
  -H "Content-Type: application/json" \
  -d '{"userIds": ["user_00001", "user_00002", "user_00003"]}'
```

### Check Batch Status
```bash
curl http://localhost:3000/api/documents/batch/{batchId}
```

### Download PDF
```bash
curl -o document.pdf http://localhost:3000/api/documents/{documentId}
```

### Health Check
```bash
curl http://localhost:3000/health
```

### Prometheus Metrics
```bash
curl http://localhost:3000/metrics
```

### Dashboard
```bash
curl http://localhost:3000/metrics/dashboard
```

## Benchmark

```bash
# With docker-compose running:
npm run benchmark

# Custom batch size:
BATCH_SIZE=500 npm run benchmark
```

The benchmark generates an HTML report in `benchmark/reports/` with:
- Total processing time
- Documents per second throughput
- Progress over time chart
- Throughput chart
- Memory and CPU usage

## Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | API server port |
| `MONGODB_URI` | `mongodb://localhost:27017/document-service` | MongoDB connection string |
| `REDIS_HOST` | `localhost` | Redis host |
| `REDIS_PORT` | `6379` | Redis port |
| `QUEUE_CONCURRENCY` | `10` | Number of parallel jobs per worker |
| `PDF_TIMEOUT_MS` | `5000` | Max time for PDF generation |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Rate limit window |
| `RATE_LIMIT_MAX_REQUESTS` | `100` | Max requests per window |

## Resilience Features

- **Retry with exponential backoff**: Failed jobs retry 3 times (1s, 2s, 4s delays)
- **Circuit breaker**: DocuSign integration uses circuit breaker pattern (opens after 50% failure rate)
- **Redis fallback**: In-memory queue fallback when Redis is unavailable
- **PDF timeout**: 5-second timeout on PDF generation with worker thread termination
- **Graceful shutdown**: SIGTERM handler waits for in-progress jobs to complete
- **Health checks**: `/health` endpoint monitors MongoDB, Redis, and queue status

## Observability

- **Structured JSON logs**: Winston logger with correlation IDs (batchId, documentId)
- **Prometheus metrics**: `documents_generated_total`, `batch_processing_duration_seconds`, `queue_size`, `pdf_generation_duration_seconds`, `circuit_breaker_state`
- **Text dashboard**: `/metrics/dashboard` for quick status overview

## Project Structure

```
src/
  index.ts              # Express API entry point
  worker.ts             # BullMQ worker process
  swagger.ts            # OpenAPI specification
  config/               # Environment configuration
  models/               # Mongoose schemas (User, Batch, Document)
  routes/               # Express routes (documents, health, metrics)
  services/             # Business logic (queue, PDF generation, GridFS, DocuSign)
  middleware/            # Rate limiting, error handling
  utils/                # Logger, metrics, graceful shutdown, seed
  types/                # TypeScript type definitions
tests/                  # Integration tests (Vitest)
benchmark/              # Benchmark script with HTML report generation
```

## Testing

```bash
# Run integration tests (requires MongoDB running)
npm test

# Watch mode
npm run test:watch
```

## License

ISC
