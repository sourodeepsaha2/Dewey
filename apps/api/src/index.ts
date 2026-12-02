import { createApp } from './app';
import {
  loadConfig,
  logger,
  initTracer,
  initSentry,
  getShutdownManager,
} from '@dewey/shared';

async function bootstrap(): Promise<void> {
  // 1. Validate environment configuration at startup
  const config = loadConfig();

  // 2. Initialize OpenTelemetry tracing & Sentry error reporting
  initTracer({ serviceName: config.OTEL_SERVICE_NAME });
  initSentry();

  // 3. Initialize application
  const app = createApp();

  const server = app.listen(config.PORT, () => {
    logger.info(
      {
        port: config.PORT,
        env: config.NODE_ENV,
        docs: `http://localhost:${config.PORT}/v1/docs`,
        metrics: `http://localhost:${config.PORT}/metrics`,
      },
      'Dewey API service started',
    );
  });

  // 4. Attach graceful shutdown manager and signal handlers
  const shutdownManager = getShutdownManager(config.SHUTDOWN_TIMEOUT_MS);
  shutdownManager.attachHttpServer(server);
  shutdownManager.setupSignalHandlers();
}

bootstrap().catch(err => {
  // eslint-disable-next-line no-console
  console.error('Fatal error during application startup:', err);
  process.exit(1);
});
