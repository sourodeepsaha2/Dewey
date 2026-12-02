import { Router, Request, Response } from 'express';
import swaggerUi from 'swagger-ui-express';

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Dewey Multi-Tenant RAG API',
    version: '1.0.0',
    description:
      'Production-grade multi-tenant RAG platform API with RLS and API key authentication.',
  },
  servers: [
    {
      url: '/v1',
      description: 'API Version 1',
    },
    {
      url: '/',
      description: 'Root',
    },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Short-lived JWT access token for user authentication.',
      },
      apiKeyAuth: {
        type: 'apiKey',
        in: 'header',
        name: 'X-API-Key',
        description:
          'API Key (format: rag_live_<8-char-prefix>_<secret>) for service authentication.',
      },
    },
    schemas: {
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: { type: 'string', example: 'BAD_REQUEST' },
              message: { type: 'string', example: 'Invalid request' },
              details: { type: 'object' },
            },
          },
        },
      },
      RegisterRequest: {
        type: 'object',
        required: ['email', 'password', 'name', 'orgName', 'orgSlug'],
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string', minLength: 8 },
          name: { type: 'string' },
          orgName: { type: 'string' },
          orgSlug: { type: 'string', pattern: '^[a-z0-9-]+$' },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string' },
          orgId: { type: 'string', format: 'uuid' },
        },
      },
      RefreshRequest: {
        type: 'object',
        required: ['refreshToken'],
        properties: {
          refreshToken: { type: 'string' },
        },
      },
      CreateApiKeyRequest: {
        type: 'object',
        required: ['name', 'scopes'],
        properties: {
          name: { type: 'string' },
          scopes: {
            type: 'array',
            items: { type: 'string', enum: ['chat:read', 'docs:write', 'docs:read'] },
          },
          expiresAt: { type: 'string', format: 'date-time' },
        },
      },
      ChatRequest: {
        type: 'object',
        required: ['message'],
        properties: {
          message: { type: 'string', description: 'User question to answer from verified context' },
          sessionId: {
            type: 'string',
            format: 'uuid',
            description: 'Optional conversation session ID',
          },
          topK: { type: 'integer', default: 5, minimum: 1, maximum: 50 },
          rrfK: { type: 'integer', default: 60, minimum: 1, maximum: 200 },
          filter: { type: 'object', description: 'Optional JSONB metadata filter' },
          reranker: { type: 'string', enum: ['noop', 'cross-encoder', 'llm'], default: 'noop' },
        },
      },
      Citation: {
        type: 'object',
        properties: {
          sourceNumber: { type: 'integer' },
          documentId: { type: 'string', format: 'uuid' },
          documentTitle: { type: 'string' },
          page: { type: 'integer', nullable: true },
          chunkId: { type: 'string', format: 'uuid' },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        summary: 'Liveness probe',
        tags: ['Health'],
        responses: {
          '200': { description: 'API is alive' },
        },
      },
    },
    '/ready': {
      get: {
        summary: 'Readiness probe',
        tags: ['Health'],
        responses: {
          '200': { description: 'Postgres and Redis are ready' },
          '503': { description: 'One or more dependencies are down' },
        },
      },
    },
    '/auth/register': {
      post: {
        summary: 'Register new user and organization',
        tags: ['Auth'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/RegisterRequest' },
            },
          },
        },
        responses: {
          '201': { description: 'User, organization, and tokens successfully created' },
          '409': { description: 'Email or organization slug already in use' },
          '422': { description: 'Validation failed' },
        },
      },
    },
    '/auth/login': {
      post: {
        summary: 'Authenticate user credentials',
        tags: ['Auth'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/LoginRequest' },
            },
          },
        },
        responses: {
          '200': { description: 'Authenticated successfully' },
          '401': { description: 'Invalid email or password' },
        },
      },
    },
    '/auth/refresh': {
      post: {
        summary: 'Rotate refresh token and issue new access token',
        tags: ['Auth'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/RefreshRequest' },
            },
          },
        },
        responses: {
          '200': { description: 'Tokens rotated successfully' },
          '401': { description: 'Invalid or expired refresh token' },
        },
      },
    },
    '/orgs/{orgId}/api-keys': {
      post: {
        summary: 'Create an API key (returns raw key once)',
        security: [{ bearerAuth: [] }],
        tags: ['API Keys'],
        parameters: [
          { name: 'orgId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateApiKeyRequest' },
            },
          },
        },
        responses: {
          '201': { description: 'API key created; rawKey is displayed only in this response' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden (requires api_keys:create permission)' },
        },
      },
      get: {
        summary: 'List API keys for an organization',
        security: [{ bearerAuth: [] }],
        tags: ['API Keys'],
        parameters: [
          { name: 'orgId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': { description: 'List of active API keys (hashes/secrets omitted)' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
        },
      },
    },
    '/orgs/{orgId}/api-keys/{keyId}': {
      delete: {
        summary: 'Revoke an API key',
        security: [{ bearerAuth: [] }],
        tags: ['API Keys'],
        parameters: [
          { name: 'orgId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'keyId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': { description: 'API key revoked' },
          '404': { description: 'API key not found' },
        },
      },
    },
    '/documents': {
      post: {
        summary: 'Upload document (multipart file or URL) for asynchronous ingestion',
        security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
        tags: ['Documents'],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                properties: {
                  file: { type: 'string', format: 'binary' },
                  title: { type: 'string' },
                },
              },
            },
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  url: { type: 'string', format: 'uri' },
                  title: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          '202': { description: 'Ingestion pipeline queued' },
          '200': {
            description: 'Duplicate document already exists; returned without reprocessing',
          },
          '400': { description: 'Plan limit exceeded or bad request' },
          '401': { description: 'Unauthorized' },
        },
      },
    },
    '/documents/{id}/status': {
      get: {
        summary: 'Get ingestion status, current stage, and progress',
        security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
        tags: ['Documents'],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': { description: 'Document and ingestion job stage progress' },
          '404': { description: 'Document not found' },
        },
      },
    },
    '/documents/{id}/replay': {
      post: {
        summary: 'Replay a failed or dead-lettered ingestion job',
        security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
        tags: ['Documents'],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': { description: 'Job reset and re-enqueued for ingestion' },
          '404': { description: 'Document or job not found' },
        },
      },
    },
    '/orgs/{orgId}/documents': {
      post: {
        summary: 'Create document in tenant scope',
        security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
        tags: ['Documents'],
        parameters: [
          { name: 'orgId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '201': { description: 'Document created' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
        },
      },
      get: {
        summary: 'List tenant documents',
        security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
        tags: ['Documents'],
        parameters: [
          { name: 'orgId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': { description: 'List of documents belonging to tenant' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
        },
      },
    },
    '/chat': {
      post: {
        summary: 'Grounded conversation chat with cited SSE token streaming',
        security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
        tags: ['Chat'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ChatRequest' },
            },
          },
        },
        responses: {
          '200': {
            description: 'Server-Sent Events stream with token deltas followed by citations',
            content: {
              'text/event-stream': {
                schema: { type: 'string' },
              },
            },
          },
          '400': { description: 'Bad request' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '422': { description: 'Validation failed' },
          '503': { description: 'LLM providers unavailable' },
        },
      },
    },
    '/usage': {
      get: {
        summary: 'Get organization token usage and daily aggregates',
        security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
        tags: ['Usage & Billing'],
        responses: {
          '200': { description: 'Daily usage aggregates, total cost and remaining quota' },
          '401': { description: 'Unauthorized' },
        },
      },
    },
    '/billing/checkout': {
      post: {
        summary: 'Create Stripe Checkout session for plan upgrade',
        security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
        tags: ['Usage & Billing'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['plan'],
                properties: {
                  plan: { type: 'string', enum: ['pro', 'enterprise'] },
                  successUrl: { type: 'string', format: 'uri' },
                  cancelUrl: { type: 'string', format: 'uri' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Stripe Checkout Session URL created' },
          '400': { description: 'Invalid plan' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
        },
      },
    },
    '/billing/webhook': {
      post: {
        summary: 'Stripe webhook receiver for asynchronous subscription updates',
        tags: ['Usage & Billing'],
        parameters: [
          {
            name: 'stripe-signature',
            in: 'header',
            required: false,
            schema: { type: 'string' },
            description: 'Stripe HMAC signature header',
          },
        ],
        responses: {
          '200': { description: 'Webhook processed or idempotent duplicate ignored' },
          '400': { description: 'Invalid signature or payload' },
        },
      },
    },
  },
};

export function createDocsRouter(): Router {
  const router = Router();

  router.get('/openapi.json', (_req: Request, res: Response) => {
    res.json(openApiSpec);
  });

  router.use('/docs', swaggerUi.serve);
  router.get('/docs', swaggerUi.setup(openApiSpec));

  return router;
}
