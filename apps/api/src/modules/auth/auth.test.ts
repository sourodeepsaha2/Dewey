import request from 'supertest';
import { createApp } from '../../app';
import { AuthService } from './auth.service';
import { IAuthRepository } from './auth.repository';
import { hashPassword } from '@dewey/shared';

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

describe('Auth Module (Register, Login, Refresh)', () => {
  let mockRepo: jest.Mocked<IAuthRepository>;
  let authService: AuthService;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    mockRepo = {
      findUserByEmail: jest.fn(),
      findUserById: jest.fn(),
      findOrgBySlug: jest.fn(),
      findOrgById: jest.fn(),
      createUser: jest.fn(),
      createOrg: jest.fn(),
      createMembership: jest.fn(),
      getUserOrganizations: jest.fn(),
      createRefreshToken: jest.fn(),
      findActiveRefreshToken: jest.fn(),
      revokeRefreshToken: jest.fn(),
    };

    authService = new AuthService(mockRepo);
    app = createApp();
  });

  describe('AuthService Logic', () => {
    it('registers user, org, and creates owner membership with tokens', async () => {
      mockRepo.findUserByEmail.mockResolvedValue(null);
      mockRepo.findOrgBySlug.mockResolvedValue(null);

      mockRepo.createUser.mockResolvedValue({
        id: '11111111-1111-1111-1111-111111111111',
        email: 'founder@dewey.ai',
        password_hash: 'hashed',
        name: 'Founder',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      mockRepo.createOrg.mockResolvedValue({
        id: '22222222-2222-2222-2222-222222222222',
        name: 'Dewey Corp',
        slug: 'dewey-corp',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      // Mock withTenant execution inside service
      const res = await authService.register({
        email: 'founder@dewey.ai',
        password: 'Password123!',
        name: 'Founder',
        orgName: 'Dewey Corp',
        orgSlug: 'dewey-corp',
      });

      expect(res.user.email).toBe('founder@dewey.ai');
      expect(res.org.slug).toBe('dewey-corp');
      expect(res.org.role).toBe('owner');
      expect(res.tokens.accessToken).toBeDefined();
      expect(res.tokens.refreshToken).toBeDefined();
    });

    it('rejects registration when email is already registered', async () => {
      mockRepo.findUserByEmail.mockResolvedValue({
        id: '11111111-1111-1111-1111-111111111111',
        email: 'existing@dewey.ai',
        password_hash: 'hashed',
        name: 'Existing',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      await expect(
        authService.register({
          email: 'existing@dewey.ai',
          password: 'Password123!',
          name: 'Existing',
          orgName: 'New Org',
          orgSlug: 'new-org',
        }),
      ).rejects.toThrow('A user with this email address already exists');
    });

    it('authenticates valid credentials and issues tokens on login', async () => {
      const password = 'SecretPassword123!';
      const passwordHash = await hashPassword(password);

      mockRepo.findUserByEmail.mockResolvedValue({
        id: '11111111-1111-1111-1111-111111111111',
        email: 'alice@dewey.ai',
        password_hash: passwordHash,
        name: 'Alice',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      mockRepo.getUserOrganizations.mockResolvedValue([
        {
          org_id: '22222222-2222-2222-2222-222222222222',
          org_name: 'Acme',
          org_slug: 'acme',
          role: 'owner',
        },
      ]);

      const res = await authService.login({
        email: 'alice@dewey.ai',
        password,
      });

      expect(res.user.email).toBe('alice@dewey.ai');
      expect(res.org.name).toBe('Acme');
      expect(res.tokens.accessToken).toBeDefined();
    });

    it('rejects invalid password on login', async () => {
      const passwordHash = await hashPassword('correctPassword');

      mockRepo.findUserByEmail.mockResolvedValue({
        id: '11111111-1111-1111-1111-111111111111',
        email: 'alice@dewey.ai',
        password_hash: passwordHash,
        name: 'Alice',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      await expect(
        authService.login({
          email: 'alice@dewey.ai',
          password: 'wrongPassword',
        }),
      ).rejects.toThrow('Invalid email or password');
    });

    it('rotates refresh token and issues new tokens', async () => {
      const rawRefreshToken = 'abc123refresh';
      const userId = '11111111-1111-1111-1111-111111111111';
      const orgId = '22222222-2222-2222-2222-222222222222';

      mockRepo.findActiveRefreshToken.mockResolvedValue({
        id: 'token-uuid',
        user_id: userId,
        org_id: orgId,
        token_hash: 'hash',
        expires_at: new Date(Date.now() + 100000).toISOString(),
        revoked_at: null,
        created_at: new Date().toISOString(),
      });

      mockRepo.findUserById.mockResolvedValue({
        id: userId,
        email: 'alice@dewey.ai',
        password_hash: 'hash',
        name: 'Alice',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      mockRepo.getUserOrganizations.mockResolvedValue([
        {
          org_id: orgId,
          org_name: 'Acme',
          org_slug: 'acme',
          role: 'member',
        },
      ]);

      const res = await authService.refresh({ refreshToken: rawRefreshToken });

      expect(res.tokens.accessToken).toBeDefined();
      expect(res.tokens.refreshToken).toBeDefined();
      expect(res.tokens.refreshToken).not.toBe(rawRefreshToken);
    });
  });

  describe('HTTP Endpoints Validation', () => {
    it('validates request payload on POST /v1/auth/register and rejects short passwords', async () => {
      const res = await request(app).post('/v1/auth/register').send({
        email: 'invalid-email',
        password: 'short',
        name: 'Test',
        orgName: 'Org',
        orgSlug: 'Invalid Slug!',
      });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('validates request payload on POST /v1/auth/login', async () => {
      const res = await request(app).post('/v1/auth/login').send({
        email: 'not-an-email',
      });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });
});
