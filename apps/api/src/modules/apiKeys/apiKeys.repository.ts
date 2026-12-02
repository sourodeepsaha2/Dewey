import { PoolClient } from 'pg';
import { ApiKeyScope } from '@dewey/shared';

export interface ApiKeyDbRecord {
  id: string;
  org_id: string;
  name: string;
  prefix: string;
  key_hash: string;
  scopes: ApiKeyScope[];
  expires_at: string | null;
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
}

export interface IApiKeysRepository {
  createApiKey(
    data: {
      orgId: string;
      name: string;
      prefix: string;
      keyHash: string;
      scopes: ApiKeyScope[];
      expiresAt?: Date | null;
    },
    client: PoolClient,
  ): Promise<ApiKeyDbRecord>;

  listApiKeys(orgId: string, client: PoolClient): Promise<ApiKeyDbRecord[]>;
  findApiKeyById(orgId: string, keyId: string, client: PoolClient): Promise<ApiKeyDbRecord | null>;
  revokeApiKey(orgId: string, keyId: string, client: PoolClient): Promise<boolean>;
}

export class ApiKeysRepository implements IApiKeysRepository {
  public async createApiKey(
    data: {
      orgId: string;
      name: string;
      prefix: string;
      keyHash: string;
      scopes: ApiKeyScope[];
      expiresAt?: Date | null;
    },
    client: PoolClient,
  ): Promise<ApiKeyDbRecord> {
    const res = await client.query<ApiKeyDbRecord>(
      `INSERT INTO api_keys (org_id, name, prefix, key_hash, scopes, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, org_id, name, prefix, key_hash, scopes, expires_at, revoked_at, last_used_at, created_at`,
      [
        data.orgId,
        data.name.trim(),
        data.prefix,
        data.keyHash,
        data.scopes,
        data.expiresAt ?? null,
      ],
    );
    const row = res.rows[0];
    if (!row) throw new Error('Failed to create API key');
    return row;
  }

  public async listApiKeys(orgId: string, client: PoolClient): Promise<ApiKeyDbRecord[]> {
    const res = await client.query<ApiKeyDbRecord>(
      `SELECT id, org_id, name, prefix, key_hash, scopes, expires_at, revoked_at, last_used_at, created_at
       FROM api_keys
       WHERE org_id = $1 AND revoked_at IS NULL
       ORDER BY created_at DESC`,
      [orgId],
    );
    return res.rows;
  }

  public async findApiKeyById(
    orgId: string,
    keyId: string,
    client: PoolClient,
  ): Promise<ApiKeyDbRecord | null> {
    const res = await client.query<ApiKeyDbRecord>(
      `SELECT id, org_id, name, prefix, key_hash, scopes, expires_at, revoked_at, last_used_at, created_at
       FROM api_keys
       WHERE id = $1 AND org_id = $2`,
      [keyId, orgId],
    );
    return res.rows[0] ?? null;
  }

  public async revokeApiKey(orgId: string, keyId: string, client: PoolClient): Promise<boolean> {
    const res = await client.query(
      `UPDATE api_keys
       SET revoked_at = NOW()
       WHERE id = $1 AND org_id = $2 AND revoked_at IS NULL`,
      [keyId, orgId],
    );
    return (res.rowCount ?? 0) > 0;
  }
}
