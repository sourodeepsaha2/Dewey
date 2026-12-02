import { generateApiKey, hashApiKey, extractApiKeyPrefix, timingSafeEqualHashes } from './apiKey';

describe('API Key Generation & Verification', () => {
  it('generates an API key adhering to the format rag_live_<8-char prefix>_<secret>', () => {
    const key = generateApiKey();

    expect(key.rawKey.startsWith('rag_live_')).toBe(true);
    expect(key.prefix).toHaveLength(8);
    expect(key.rawKey).toContain(`rag_live_${key.prefix}_`);
    expect(key.keyHash).toHaveLength(64);
    expect(key.keyHash).toBe(hashApiKey(key.rawKey));
  });

  it('correctly extracts 8-character prefix from valid API keys', () => {
    const key = generateApiKey();
    const extracted = extractApiKeyPrefix(key.rawKey);
    expect(extracted).toBe(key.prefix);
  });

  it('returns null when extracting prefix from malformed keys', () => {
    expect(extractApiKeyPrefix('invalid_key')).toBeNull();
    expect(extractApiKeyPrefix('rag_live_short_12345')).toBeNull();
    expect(extractApiKeyPrefix('rag_test_12345678_secret')).toBeNull();
  });

  it('performs timing-safe comparison between stored hash and candidate hash', () => {
    const key = generateApiKey();
    const validCandidateHash = hashApiKey(key.rawKey);
    const wrongCandidateHash = hashApiKey('rag_live_12345678_wrongsecret');

    expect(timingSafeEqualHashes(key.keyHash, validCandidateHash)).toBe(true);
    expect(timingSafeEqualHashes(key.keyHash, wrongCandidateHash)).toBe(false);
  });

  it('safely rejects comparison if hash lengths or types differ', () => {
    const key = generateApiKey();
    expect(timingSafeEqualHashes(key.keyHash, 'short')).toBe(false);
    expect(timingSafeEqualHashes('', key.keyHash)).toBe(false);
  });
});
