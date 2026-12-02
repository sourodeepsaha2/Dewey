import { ApiKeysService } from './apiKeys.service';
import { IApiKeysRepository } from './apiKeys.repository';

jest.mock('@dewey/shared', () => {
  const actual = jest.requireActual('@dewey/shared');
  return {
    ...actual,
    withTenant: jest.fn(async (_orgId: string, fn: (client: unknown) => Promise<unknown>) => {
      const mockClient = {
        query: jest.fn().mockResolvedValue({ rows: [], rowCount: 1 }),
      };
      return fn(mockClient);
    }),
  };
});

describe('API Keys Service', () => {
  let mockRepo: jest.Mocked<IApiKeysRepository>;
  let service: ApiKeysService;
  const testOrgId = '11111111-2222-3333-4444-555555555555';

  beforeEach(() => {
    mockRepo = {
      createApiKey: jest.fn(),
      listApiKeys: jest.fn(),
      findApiKeyById: jest.fn(),
      revokeApiKey: jest.fn(),
    };
    service = new ApiKeysService(mockRepo);
  });

  it('creates an API key, returning the rawKey only on creation and persisting the SHA-256 hash', async () => {
    mockRepo.createApiKey.mockImplementation(async data => ({
      id: 'key-uuid-1',
      org_id: data.orgId,
      name: data.name,
      prefix: data.prefix,
      key_hash: data.keyHash,
      scopes: data.scopes,
      expires_at: data.expiresAt ? data.expiresAt.toISOString() : null,
      revoked_at: null,
      last_used_at: null,
      created_at: new Date().toISOString(),
    }));

    const result = await service.createApiKey(testOrgId, {
      name: 'Production Ingestion Key',
      scopes: ['docs:write', 'docs:read'],
    });

    expect(result.id).toBe('key-uuid-1');
    expect(result.name).toBe('Production Ingestion Key');
    expect(result.rawKey).toBeDefined();
    expect(result.rawKey.startsWith(`rag_live_${result.prefix}_`)).toBe(true);
    expect(result.scopes).toEqual(['docs:write', 'docs:read']);
    expect(mockRepo.createApiKey).toHaveBeenCalled();
  });

  it('lists API keys for an organization without ever exposing raw keys or key hashes', async () => {
    mockRepo.listApiKeys.mockResolvedValue([
      {
        id: 'key-uuid-1',
        org_id: testOrgId,
        name: 'Ingestion Service',
        prefix: 'abc12345',
        key_hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        scopes: ['docs:write'],
        expires_at: null,
        revoked_at: null,
        last_used_at: null,
        created_at: new Date().toISOString(),
      },
    ]);

    const items = await service.listApiKeys(testOrgId);

    expect(items).toHaveLength(1);
    const item = items[0];
    expect(item?.prefix).toBe('abc12345');
    // Ensure rawKey and key_hash are never present
    expect((item as Record<string, unknown>).rawKey).toBeUndefined();
    expect((item as Record<string, unknown>).key_hash).toBeUndefined();
    expect((item as Record<string, unknown>).keyHash).toBeUndefined();
  });

  it('revokes an API key successfully', async () => {
    mockRepo.revokeApiKey.mockResolvedValue(true);

    const result = await service.deleteApiKey(testOrgId, 'key-uuid-1');
    expect(result.success).toBe(true);
  });

  it('throws 404 AppError when revoking nonexistent or already revoked key', async () => {
    mockRepo.revokeApiKey.mockResolvedValue(false);

    await expect(service.deleteApiKey(testOrgId, 'nonexistent')).rejects.toThrow(
      'API key not found or already revoked',
    );
  });
});
