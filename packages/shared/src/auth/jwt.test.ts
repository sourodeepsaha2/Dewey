import { signAccessToken, verifyAccessToken, generateRefreshToken, hashRefreshToken } from './jwt';
import { AppError } from '../errors/AppError';

describe('JWT & Token Service', () => {
  const mockPayload = {
    sub: '11111111-2222-3333-4444-555555555555',
    email: 'engineer@dewey.ai',
    orgId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    role: 'owner' as const,
  };

  it('signs and verifies a valid short-lived access token', () => {
    const token = signAccessToken(mockPayload);
    expect(typeof token).toBe('string');

    const decoded = verifyAccessToken(token);
    expect(decoded.sub).toBe(mockPayload.sub);
    expect(decoded.email).toBe(mockPayload.email);
    expect(decoded.orgId).toBe(mockPayload.orgId);
    expect(decoded.role).toBe(mockPayload.role);
  });

  it('rejects expired or tampered access tokens with AppError 401', () => {
    const expiredToken = signAccessToken(mockPayload, '-1s');
    expect(() => verifyAccessToken(expiredToken)).toThrow(AppError);

    const tampered = `${signAccessToken(mockPayload)}extra`;
    expect(() => verifyAccessToken(tampered)).toThrow(AppError);
  });

  it('generates random rotating refresh tokens and computes SHA-256 hash', () => {
    const token1 = generateRefreshToken();
    const token2 = generateRefreshToken();

    expect(token1.rawToken).not.toBe(token2.rawToken);
    expect(token1.tokenHash).toHaveLength(64);
    expect(token1.tokenHash).toBe(hashRefreshToken(token1.rawToken));
  });
});
