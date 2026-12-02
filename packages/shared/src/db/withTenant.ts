import { Pool, PoolClient } from 'pg';
import { getPool } from './pool';
import { AppError } from '../errors/AppError';
import { logger } from '../logging/logger';

/**
 * Executes a callback within a transactional tenant boundary.
 * Opens a PostgreSQL transaction and executes `set_config('app.current_org', orgId, true)`.
 * Because `is_local` is set to `true`, the configuration automatically resets when
 * the transaction ends (COMMIT or ROLLBACK).
 *
 * All tenant queries must run inside this block using the provided PoolClient.
 */
export async function withTenant<T>(
  orgId: string,
  fn: (client: PoolClient) => Promise<T>,
  poolInstance: Pool = getPool(),
): Promise<T> {
  if (!orgId || typeof orgId !== 'string' || orgId.trim() === '') {
    throw AppError.tenantRequired('Valid tenant organization ID is required');
  }

  const client = await poolInstance.connect();

  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_org', $1, true)", [orgId.trim()]);

    const result = await fn(client);

    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      logger.error({ rollbackErr }, 'Failed to rollback transaction in withTenant');
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Helper to inspect the current transaction's tenant context.
 * Returns null if not set or empty.
 */
export async function getCurrentTenant(client: PoolClient): Promise<string | null> {
  const result = await client.query("SELECT current_setting('app.current_org', true) AS org");
  const org = result.rows[0]?.org;
  return org && org.trim() !== '' ? org : null;
}
