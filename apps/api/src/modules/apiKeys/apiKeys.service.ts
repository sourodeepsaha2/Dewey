import { IApiKeysRepository, ApiKeysRepository } from './apiKeys.repository';
import { CreateApiKeyRequest, CreateApiKeyResponse, ApiKeyItem } from './apiKeys.schemas';
import { generateApiKey, withTenant, AppError } from '@dewey/shared';

export class ApiKeysService {
  constructor(private readonly apiKeyRepo: IApiKeysRepository = new ApiKeysRepository()) {}

  public async createApiKey(
    orgId: string,
    input: CreateApiKeyRequest,
  ): Promise<CreateApiKeyResponse> {
    // 1. Generate key: prefix, secret, raw key and SHA-256 hash
    const { rawKey, prefix, keyHash } = generateApiKey();
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;

    // 2. Persist in database within tenant transaction
    const record = await withTenant(orgId, async client => {
      return this.apiKeyRepo.createApiKey(
        {
          orgId,
          name: input.name,
          prefix,
          keyHash,
          scopes: input.scopes,
          expiresAt,
        },
        client,
      );
    });

    // 3. Return rawKey ONCE to caller
    return {
      id: record.id,
      orgId: record.org_id,
      name: record.name,
      prefix: record.prefix,
      rawKey,
      scopes: record.scopes,
      expiresAt: record.expires_at,
      createdAt: record.created_at,
    };
  }

  public async listApiKeys(orgId: string): Promise<ApiKeyItem[]> {
    return withTenant(orgId, async client => {
      const records = await this.apiKeyRepo.listApiKeys(orgId, client);
      return records.map(r => ({
        id: r.id,
        orgId: r.org_id,
        name: r.name,
        prefix: r.prefix,
        scopes: r.scopes,
        expiresAt: r.expires_at,
        lastUsedAt: r.last_used_at,
        createdAt: r.created_at,
      }));
    });
  }

  public async deleteApiKey(orgId: string, keyId: string): Promise<{ success: boolean }> {
    return withTenant(orgId, async client => {
      const revoked = await this.apiKeyRepo.revokeApiKey(orgId, keyId, client);
      if (!revoked) {
        throw AppError.notFound('API key not found or already revoked');
      }
      return { success: true };
    });
  }
}
