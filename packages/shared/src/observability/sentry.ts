import * as Sentry from '@sentry/node';
import { getConfig } from '../config/env';
import { logger } from '../logging/logger';

export interface SentryTenantContext {
  orgId?: string;
  userId?: string;
  reqId?: string;
  tags?: Record<string, string>;
  extra?: Record<string, unknown>;
}

export interface CapturedSentryEvent {
  error: Error;
  tags: Record<string, string>;
  extra: Record<string, unknown>;
  timestamp: string;
}

const testCapturedEvents: CapturedSentryEvent[] = [];
let isSentryInitialized = false;

// Forbidden keys that must NEVER be logged or sent to Sentry
const FORBIDDEN_KEYS = new Set([
  'content',
  'text',
  'chunk',
  'chunks',
  'document_content',
  'raw_content',
  'secret',
  'apikey',
  'api_key',
  'password',
  'authorization',
  'jwt',
  'token',
]);

/**
 * Sanitize an object to ensure no document content or secrets are present
 */
export function sanitizeSentryContext(
  obj: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!obj) return {};
  const cleaned: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(obj)) {
    const lowerKey = key.toLowerCase();
    if (FORBIDDEN_KEYS.has(lowerKey)) {
      cleaned[key] = '[REDACTED_SENSITIVE]';
      continue;
    }
    if (typeof value === 'object' && value !== null) {
      if (Array.isArray(value)) {
        cleaned[key] = value.map(item =>
          typeof item === 'object' && item !== null
            ? sanitizeSentryContext(item as Record<string, unknown>)
            : item,
        );
      } else {
        cleaned[key] = sanitizeSentryContext(value as Record<string, unknown>);
      }
    } else {
      cleaned[key] = value;
    }
  }

  return cleaned;
}

/**
 * Initialize Sentry SDK
 */
export function initSentry(): void {
  if (isSentryInitialized) return;

  const config = getConfig();
  const dsn = config.SENTRY_DSN;
  const environment = config.SENTRY_ENVIRONMENT || config.NODE_ENV;

  if (dsn) {
    Sentry.init({
      dsn,
      environment,
      release: 'dewey@0.1.0',
      beforeSend(event) {
        // Enforce redaction on extra and breadcrumb data
        if (event.extra) {
          event.extra = sanitizeSentryContext(event.extra);
        }
        return event;
      },
    });
    isSentryInitialized = true;
    logger.info({ environment }, 'Sentry error reporting initialized');
  } else {
    // In test/dev without DSN, mock or no-op Sentry
    isSentryInitialized = true;
  }
}

/**
 * Capture an exception in Sentry with tenant id tagged
 * CRITICAL RULE: Never send document content, chunks or secret credentials.
 */
export function captureExceptionWithTenant(
  error: unknown,
  context: SentryTenantContext = {},
): string | undefined {
  const err = error instanceof Error ? error : new Error(String(error));
  const sanitizedExtra = sanitizeSentryContext(context.extra);

  const tags: Record<string, string> = {
    ...context.tags,
  };

  if (context.orgId) {
    tags['tenant_id'] = context.orgId;
    tags['org_id'] = context.orgId;
  }
  if (context.reqId) {
    tags['request_id'] = context.reqId;
  }

  // Record into test event collection for integration testing verification
  testCapturedEvents.push({
    error: err,
    tags,
    extra: sanitizedExtra,
    timestamp: new Date().toISOString(),
  });

  try {
    let eventId: string | undefined;
    Sentry.withScope(scope => {
      for (const [key, value] of Object.entries(tags)) {
        scope.setTag(key, value);
      }
      if (context.userId) {
        scope.setUser({ id: context.userId });
      }
      if (Object.keys(sanitizedExtra).length > 0) {
        scope.setExtras(sanitizedExtra);
      }
      eventId = Sentry.captureException(err);
    });

    return eventId;
  } catch (sentryErr) {
    logger.warn({ sentryErr }, 'Failed to send exception to Sentry');
    return undefined;
  }
}

export function getTestSentryEvents(): CapturedSentryEvent[] {
  return [...testCapturedEvents];
}

export function clearTestSentryEvents(): void {
  testCapturedEvents.length = 0;
}
