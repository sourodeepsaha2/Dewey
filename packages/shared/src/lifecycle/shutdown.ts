import { Server } from 'http';
import { logger } from '../logging/logger';
import { closePool } from '../db/pool';
import { closeRedis } from '../redis/client';
import { closeQueues } from '../queue/ingestionQueue';

export interface CleanupHook {
  name: string;
  fn: () => Promise<void>;
}

export class ShutdownManager {
  private shuttingDown = false;
  private activeRequests = 0;
  private server: Server | null = null;
  private readonly cleanupHooks: CleanupHook[] = [];
  private shutdownPromise: Promise<void> | null = null;

  constructor(private readonly timeoutMs: number = 10000) {
    // Default cleanup hooks
    this.registerCleanupHook('bullmq_queues', async () => {
      await closeQueues();
    });
    this.registerCleanupHook('redis', async () => {
      await closeRedis();
    });
    this.registerCleanupHook('postgres_pool', async () => {
      await closePool();
    });
  }

  public isShutdownInitiated(): boolean {
    return this.shuttingDown;
  }

  public attachHttpServer(server: Server): void {
    this.server = server;
  }

  public incrementActiveRequests(): void {
    this.activeRequests += 1;
  }

  public decrementActiveRequests(): void {
    this.activeRequests = Math.max(0, this.activeRequests - 1);
  }

  public getActiveRequestsCount(): number {
    return this.activeRequests;
  }

  public registerCleanupHook(name: string, fn: () => Promise<void>): void {
    this.cleanupHooks.push({ name, fn });
  }

  public async shutdown(signal = 'SIGTERM', exitProcess = false): Promise<void> {
    if (this.shutdownPromise) {
      return this.shutdownPromise;
    }

    this.shuttingDown = true;
    logger.info({ signal, activeRequests: this.activeRequests }, 'Graceful shutdown initiated');

    this.shutdownPromise = (async () => {
      // 1. Stop accepting new connections on HTTP server
      if (this.server) {
        await new Promise<void>(resolve => {
          this.server?.close(err => {
            if (err) {
              logger.warn({ err }, 'Error closing HTTP server');
            } else {
              logger.info('HTTP server stopped accepting new connections');
            }
            resolve();
          });
        });
      }

      // 2. Wait for in-flight requests to complete within timeout
      const startTime = Date.now();
      while (this.activeRequests > 0) {
        if (Date.now() - startTime > this.timeoutMs) {
          logger.warn(
            { remainingRequests: this.activeRequests },
            'Timeout reached while waiting for in-flight requests to complete',
          );
          break;
        }
        await new Promise(r => setTimeout(r, 50));
      }

      logger.info('All in-flight requests finished');

      // 3. Execute cleanup hooks (Queues, Redis, DB)
      for (const hook of this.cleanupHooks) {
        try {
          logger.info({ hook: hook.name }, 'Running cleanup hook');
          await hook.fn();
        } catch (err) {
          logger.error({ hook: hook.name, err }, 'Cleanup hook failed');
        }
      }

      logger.info('Graceful shutdown completed successfully');

      if (exitProcess) {
        process.exit(0);
      }
    })();

    return this.shutdownPromise;
  }

  public setupSignalHandlers(): void {
    const handleSignal = (sig: string) => {
      this.shutdown(sig, true).catch(err => {
        logger.error({ err }, 'Fatal error during shutdown');
        process.exit(1);
      });
    };

    process.once('SIGTERM', () => handleSignal('SIGTERM'));
    process.once('SIGINT', () => handleSignal('SIGINT'));
  }

  public resetForTesting(): void {
    this.shuttingDown = false;
    this.activeRequests = 0;
    this.server = null;
    this.shutdownPromise = null;
  }
}

let shutdownManagerInstance: ShutdownManager | null = null;

export function getShutdownManager(timeoutMs?: number): ShutdownManager {
  if (!shutdownManagerInstance) {
    shutdownManagerInstance = new ShutdownManager(timeoutMs);
  }
  return shutdownManagerInstance;
}
