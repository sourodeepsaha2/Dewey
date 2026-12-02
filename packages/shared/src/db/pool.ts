import { Pool, PoolConfig } from 'pg';
import { getConfig } from '../config/env';
import { logger } from '../logging/logger';

let appPool: Pool | null = null;
let adminPool: Pool | null = null;

export function createAppPoolConfig(): PoolConfig {
  const config = getConfig();

  if (config.DATABASE_URL) {
    return { connectionString: config.DATABASE_URL };
  }

  return {
    host: config.DB_HOST,
    port: config.DB_PORT,
    user: config.DB_USER, // Non-owner role: rag_app
    password: config.DB_PASSWORD,
    database: config.DB_NAME,
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  };
}

export function createAdminPoolConfig(): PoolConfig {
  const config = getConfig();
  return {
    host: config.DB_HOST,
    port: config.DB_PORT,
    user: config.DB_ADMIN_USER, // Superuser / owner: postgres
    password: config.DB_ADMIN_PASSWORD,
    database: config.DB_NAME,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  };
}

export function getPool(): Pool {
  if (!appPool) {
    appPool = new Pool(createAppPoolConfig());
    appPool.on('error', err => {
      logger.error({ err }, 'Unexpected database client error in pool');
    });
  }
  return appPool;
}

export function getAdminPool(): Pool {
  if (!adminPool) {
    adminPool = new Pool(createAdminPoolConfig());
    adminPool.on('error', err => {
      logger.error({ err }, 'Unexpected database client error in admin pool');
    });
  }
  return adminPool;
}

export async function closePool(): Promise<void> {
  if (appPool) {
    await appPool.end();
    appPool = null;
  }
  if (adminPool) {
    await adminPool.end();
    adminPool = null;
  }
}

export async function checkPostgres(poolInstance: Pool = getPool()): Promise<boolean> {
  try {
    const res = await poolInstance.query('SELECT 1 AS ready');
    return res.rows[0]?.ready === 1;
  } catch (err) {
    logger.warn({ err }, 'Postgres health check failed');
    return false;
  }
}
