import { hashPassword, verifyPassword } from './password';

describe('Password Service (Argon2id)', () => {
  it('hashes password with Argon2id and verifies valid password', async () => {
    const rawPassword = 'CorrectHorseBatteryStaple123!';
    const hash = await hashPassword(rawPassword);

    expect(hash).toBeDefined();
    expect(hash.startsWith('$argon2id$')).toBe(true);

    const isValid = await verifyPassword(hash, rawPassword);
    expect(isValid).toBe(true);
  });

  it('rejects incorrect passwords', async () => {
    const hash = await hashPassword('my-secret-password');
    const isValid = await verifyPassword(hash, 'wrong-password');
    expect(isValid).toBe(false);
  });

  it('handles invalid hash formats gracefully without throwing unhandled exceptions', async () => {
    const isValid = await verifyPassword('not-a-valid-argon2-hash', 'test');
    expect(isValid).toBe(false);
  });
});
