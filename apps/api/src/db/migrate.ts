import runner from 'node-pg-migrate';
import path from 'path';
import { getConfig, logger } from '@dewey/shared';

export async function runMigrations(direction: 'up' | 'down' = 'up'): Promise<void> {
  const config = getConfig();
  const databaseUrl =
    config.DATABASE_URL ||
    `postgresql://${config.DB_ADMIN_USER}:${config.DB_ADMIN_PASSWORD}@${config.DB_HOST}:${config.DB_PORT}/${config.DB_NAME}`;

  logger.info({ direction }, 'Starting database migrations...');

  try {
    await runner({
      databaseUrl,
      dir: path.resolve(__dirname, 'migrations'),
      direction,
      migrationsTable: 'pgmigrations',
      count: Infinity,
      verbose: true,
    });
    logger.info('Database migrations completed successfully');
  } catch (err) {
    logger.error({ err }, 'Database migration failed');
    throw err;
  }
}

if (require.main === module) {
  const direction = (process.argv[2] as 'up' | 'down') || 'up';
  runMigrations(direction)
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
