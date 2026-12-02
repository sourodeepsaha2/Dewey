import crypto from 'crypto';

export const API_KEY_SCOPES = ['chat:read', 'docs:write', 'docs:read'] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export interface GeneratedApiKey {
  rawKey: string;
  prefix: string;
  keyHash: string;
}

const PREFIX_LENGTH = 8;
const SECRET_BYTES = 24;
const KEY_PREFIX_PATTERN = /^rag_live_([a-zA-Z0-9]{8})_[a-zA-Z0-9_-]+$/;

/**
 * Generates an API key adhering to the format: rag_live_<8-char prefix>_<secret>
 */
export function generateApiKey(): GeneratedApiKey {
  // Generate random 8-character alphanumeric prefix
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const randomBytes = crypto.randomBytes(PREFIX_LENGTH);
  let prefix = '';
  for (let i = 0; i < PREFIX_LENGTH; i++) {
    const byte = randomBytes[i] ?? 0;
    prefix += chars[byte % chars.length] ?? 'a';
  }

  // Generate random secret
  const secret = crypto.randomBytes(SECRET_BYTES).toString('base64url');
  const rawKey = `rag_live_${prefix}_${secret}`;
  const keyHash = hashApiKey(rawKey);

  return { rawKey, prefix, keyHash };
}

/**
 * Computes the SHA-256 hash of a raw API key.
 */
export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

/**
 * Extracts the 8-character prefix from a raw API key if valid.
 */
export function extractApiKeyPrefix(rawKey: string): string | null {
  const match = KEY_PREFIX_PATTERN.exec(rawKey.trim());
  return match && match[1] ? match[1] : null;
}

/**
 * Compares two hash strings using timing-safe comparison to prevent timing attacks.
 */
export function timingSafeEqualHashes(storedHash: string, candidateHash: string): boolean {
  if (typeof storedHash !== 'string' || typeof candidateHash !== 'string') {
    return false;
  }
  const bufA = Buffer.from(storedHash, 'hex');
  const bufB = Buffer.from(candidateHash, 'hex');

  if (bufA.length !== bufB.length) {
    return false;
  }

  return crypto.timingSafeEqual(bufA, bufB);
}
