export const swaggerDocument = {
  openapi: '3.0.3',
  info: {
    title: 'Document Generation Service API',
    description:
      'High-performance batch document generation service for CERFA and convention documents. Supports processing up to 1000 documents per batch with parallel generation, retry logic, and real-time status tracking.',
    version: '1.0.0',
    contact: {
      name: 'API Support',
    },
  },
  servers: [
    {
      url: 'http://localhost:3000',
      description: 'Development server',
    },
  ],
  paths: {
    '/api/documents/batch': {
      post: {
        tags: ['Documents'],
        summary: 'Create a batch document generation job',
        description:
          'Receives an array of up to 1000 userIds and starts asynchronous document generation. Returns a batchId for tracking progress.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/BatchRequest',
              },
              example: {
                userIds: ['user_00001', 'user_00002', 'user_00003'],
              },
            },
          },
        },
        responses: {
          '202': {
            description: 'Batch accepted and processing started',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/BatchCreatedResponse',
                },
                example: {
                  batchId: '550e8400-e29b-41d4-a716-446655440000',
                  status: 'processing',
                  totalDocuments: 3,
                  message: 'Batch processing started',
                },
              },
            },
          },
          '400': {
            description: 'Invalid request body',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/Error',
                },
              },
            },
          },
          '429': {
            description: 'Rate limit exceeded',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/Error',
                },
              },
            },
          },
        },
      },
    },
    '/api/documents/batch/{batchId}': {
      get: {
        tags: ['Documents'],
        summary: 'Get batch status and document list',
        description:
          'Returns the current status of a batch (pending, processing, completed, failed) along with progress and the list of all documents.',
        parameters: [
          {
            name: 'batchId',
            in: 'path',
            required: true,
            schema: {
              type: 'string',
              format: 'uuid',
            },
            description: 'The batch identifier',
          },
        ],
        responses: {
          '200': {
            description: 'Batch status retrieved',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/BatchStatusResponse',
                },
              },
            },
          },
          '404': {
            description: 'Batch not found',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/Error',
                },
              },
            },
          },
        },
      },
    },
    '/api/documents/{documentId}': {
      get: {
        tags: ['Documents'],
        summary: 'Download a generated PDF document',
        description:
          'Returns the generated PDF file for a completed document. Returns 400 if the document is not yet ready.',
        parameters: [
          {
            name: 'documentId',
            in: 'path',
            required: true,
            schema: {
              type: 'string',
              format: 'uuid',
            },
            description: 'The document identifier',
          },
        ],
        responses: {
          '200': {
            description: 'PDF file',
            content: {
              'application/pdf': {
                schema: {
                  type: 'string',
                  format: 'binary',
                },
              },
            },
          },
          '400': {
            description: 'Document not ready',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/Error',
                },
              },
            },
          },
          '404': {
            description: 'Document not found',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/Error',
                },
              },
            },
          },
        },
      },
    },
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Health check',
        description: 'Returns the health status of the service including MongoDB, Redis, and queue checks.',
        responses: {
          '200': {
            description: 'Service is healthy or degraded',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/HealthResponse',
                },
              },
            },
          },
          '503': {
            description: 'Service is unhealthy',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/HealthResponse',
                },
              },
            },
          },
        },
      },
    },
    '/metrics': {
      get: {
        tags: ['System'],
        summary: 'Prometheus metrics',
        description: 'Returns metrics in Prometheus text exposition format.',
        responses: {
          '200': {
            description: 'Prometheus metrics',
            content: {
              'text/plain': {
                schema: {
                  type: 'string',
                },
              },
            },
          },
        },
      },
    },
    '/metrics/dashboard': {
      get: {
        tags: ['System'],
        summary: 'Text-based dashboard',
        description: 'Returns a text-based dashboard with key system metrics.',
        responses: {
          '200': {
            description: 'Dashboard text',
            content: {
              'text/plain': {
                schema: {
                  type: 'string',
                },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      BatchRequest: {
        type: 'object',
        required: ['userIds'],
        properties: {
          userIds: {
            type: 'array',
            items: {
              type: 'string',
            },
            minItems: 1,
            maxItems: 1000,
            description: 'Array of user IDs to generate documents for',
          },
        },
      },
      BatchCreatedResponse: {
        type: 'object',
        properties: {
          batchId: { type: 'string', format: 'uuid' },
          status: { type: 'string', enum: ['pending', 'processing', 'completed', 'failed'] },
          totalDocuments: { type: 'integer' },
          message: { type: 'string' },
        },
      },
      BatchStatusResponse: {
        type: 'object',
        properties: {
          batchId: { type: 'string', format: 'uuid' },
          status: { type: 'string', enum: ['pending', 'processing', 'completed', 'failed'] },
          totalDocuments: { type: 'integer' },
          completedDocuments: { type: 'integer' },
          failedDocuments: { type: 'integer' },
          progress: { type: 'string' },
          documents: {
            type: 'array',
            items: {
              $ref: '#/components/schemas/DocumentSummary',
            },
          },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      DocumentSummary: {
        type: 'object',
        properties: {
          documentId: { type: 'string', format: 'uuid' },
          userId: { type: 'string' },
          status: { type: 'string', enum: ['pending', 'processing', 'completed', 'failed'] },
          error: { type: 'string', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      HealthResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['healthy', 'degraded', 'unhealthy'] },
          mongodb: { type: 'boolean' },
          redis: { type: 'boolean' },
          queue: { type: 'boolean' },
          uptime: { type: 'integer' },
          timestamp: { type: 'string', format: 'date-time' },
        },
      },
      Error: {
        type: 'object',
        properties: {
          error: { type: 'string' },
          statusCode: { type: 'integer' },
        },
      },
    },
  },
};
