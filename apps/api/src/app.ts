import type { IncomingMessage } from 'http';
import express, { Express } from 'express';
import { requestIdMiddleware } from './middleware/requestId';
import { requestLoggerMiddleware } from './middleware/requestLogger';
import { observabilityMiddleware } from './middleware/observability';
import { securityHeadersMiddleware } from './middleware/securityHeaders';
import { centralErrorHandler } from './middleware/errorHandler';
import { createHealthRouter } from './modules/health/health.routes';
import { createAuthRouter } from './modules/auth/auth.routes';
import { createApiKeysRouter } from './modules/apiKeys/apiKeys.routes';
import { createDocumentsRouter } from './modules/documents/documents.routes';
import { createChatRouter } from './modules/chat/chat.routes';
import { createUsageRouter } from './modules/usage/usage.routes';
import { createBillingRouter } from './modules/billing/billing.routes';
import { createOrgsRouter } from './modules/orgs/orgs.routes';
import { createDocsRouter } from './docs/openapi';
import { AppError } from '@dewey/shared';

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');

  // Security headers & CORS
  app.use(securityHeadersMiddleware);

  // Basic middleware with rawBody preservation for Stripe webhook verification
  app.use(
    express.json({
      limit: '10mb',
      verify: (req: IncomingMessage & { rawBody?: Buffer }, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Tracing, Metrics & Logging
  app.use(observabilityMiddleware);
  app.use(requestIdMiddleware);
  app.use(requestLoggerMiddleware);

  // Root documentation served at /docs (as required)
  app.use(createDocsRouter());

  // Root health endpoints for load balancers / docker checks
  app.use(createHealthRouter());

  // /v1 API routes
  const v1Router = express.Router();
  v1Router.use(createHealthRouter());
  v1Router.use(createDocsRouter());
  v1Router.use('/auth', createAuthRouter());
  v1Router.use('/documents', createDocumentsRouter());
  v1Router.use('/chat', createChatRouter());
  v1Router.use('/usage', createUsageRouter());
  v1Router.use('/billing', createBillingRouter());
  v1Router.use('/orgs/:orgId/api-keys', createApiKeysRouter());
  v1Router.use('/orgs/:orgId/documents', createDocumentsRouter());
  v1Router.use('/orgs/:orgId/chat', createChatRouter());
  v1Router.use('/orgs/:orgId/usage', createUsageRouter());
  v1Router.use('/orgs/:orgId/billing', createBillingRouter());
  v1Router.use('/orgs/:orgId/settings', createOrgsRouter());

  app.use('/v1', v1Router);

  // Catch-all 404 handler
  app.use((_req, _res, next) => {
    next(AppError.notFound('The requested endpoint does not exist'));
  });

  // Central error handler
  app.use(centralErrorHandler);

  return app;
}
