import { IAuthRepository, AuthRepository } from './auth.repository';
import {
  RegisterRequest,
  LoginRequest,
  RefreshRequest,
  AuthResponse,
  RefreshResponse,
} from './auth.schemas';
import {
  hashPassword,
  verifyPassword,
  signAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  withTenant,
  AppError,
} from '@dewey/shared';

const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export class AuthService {
  constructor(private readonly authRepo: IAuthRepository = new AuthRepository()) {}

  public async register(input: RegisterRequest): Promise<AuthResponse> {
    // 1. Uniqueness checks
    const existingUser = await this.authRepo.findUserByEmail(input.email);
    if (existingUser) {
      throw AppError.conflict('A user with this email address already exists');
    }

    const existingOrg = await this.authRepo.findOrgBySlug(input.orgSlug);
    if (existingOrg) {
      throw AppError.conflict('An organization with this slug already exists');
    }

    // 2. Hash password with Argon2id
    const passwordHash = await hashPassword(input.password);

    // 3. Create global user and organization records
    const user = await this.authRepo.createUser(input.email, passwordHash, input.name);
    const org = await this.authRepo.createOrg(input.orgName, input.orgSlug);

    // 4. Provision tenant-scoped records under withTenant transaction
    const { rawToken, tokenHash } = generateRefreshToken();
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

    await withTenant(org.id, async client => {
      await this.authRepo.createMembership(user.id, org.id, 'owner', client);
      await this.authRepo.createRefreshToken(user.id, org.id, tokenHash, expiresAt, client);
    });

    // 5. Generate short-lived access token
    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      orgId: org.id,
      role: 'owner',
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
      },
      org: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        role: 'owner',
      },
      tokens: {
        accessToken,
        refreshToken: rawToken,
        expiresIn: '15m',
      },
    };
  }

  public async login(input: LoginRequest): Promise<AuthResponse> {
    // 1. Authenticate user credentials
    const user = await this.authRepo.findUserByEmail(input.email);
    if (!user) {
      throw AppError.unauthorized('Invalid email or password');
    }

    const isPasswordValid = await verifyPassword(user.password_hash, input.password);
    if (!isPasswordValid) {
      throw AppError.unauthorized('Invalid email or password');
    }

    // 2. Resolve organization memberships
    const memberships = await this.authRepo.getUserOrganizations(user.id);
    if (memberships.length === 0) {
      throw AppError.forbidden('User has no organization memberships');
    }

    let selectedMembership = memberships[0];
    if (input.orgId) {
      const match = memberships.find(m => m.org_id === input.orgId);
      if (!match) {
        throw AppError.forbidden('Forbidden: User is not a member of the requested organization');
      }
      selectedMembership = match;
    }

    if (!selectedMembership) {
      throw AppError.forbidden('Unable to resolve tenant organization');
    }

    // 3. Store rotating refresh token in tenant context
    const { rawToken, tokenHash } = generateRefreshToken();
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

    await withTenant(selectedMembership.org_id, async client => {
      await this.authRepo.createRefreshToken(
        user.id,
        selectedMembership.org_id,
        tokenHash,
        expiresAt,
        client,
      );
    });

    // 4. Generate short-lived access token
    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      orgId: selectedMembership.org_id,
      role: selectedMembership.role,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
      },
      org: {
        id: selectedMembership.org_id,
        name: selectedMembership.org_name,
        slug: selectedMembership.org_slug,
        role: selectedMembership.role,
      },
      tokens: {
        accessToken,
        refreshToken: rawToken,
        expiresIn: '15m',
      },
    };
  }

  public async refresh(input: RefreshRequest): Promise<RefreshResponse> {
    const candidateHash = hashRefreshToken(input.refreshToken);
    const tokenRecord = await this.authRepo.findActiveRefreshToken(candidateHash);

    if (!tokenRecord) {
      throw AppError.unauthorized('Invalid or expired refresh token');
    }

    const user = await this.authRepo.findUserById(tokenRecord.user_id);
    if (!user) {
      throw AppError.unauthorized('User not found');
    }

    const memberships = await this.authRepo.getUserOrganizations(user.id);
    const membership = memberships.find(m => m.org_id === tokenRecord.org_id);
    if (!membership) {
      throw AppError.forbidden('User is no longer a member of this organization');
    }

    // Rotate refresh token inside tenant boundary
    const { rawToken: newRawToken, tokenHash: newTokenHash } = generateRefreshToken();
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

    await withTenant(tokenRecord.org_id, async client => {
      await this.authRepo.revokeRefreshToken(tokenRecord.id, client);
      await this.authRepo.createRefreshToken(
        user.id,
        tokenRecord.org_id,
        newTokenHash,
        expiresAt,
        client,
      );
    });

    // Generate new access token
    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      orgId: membership.org_id,
      role: membership.role,
    });

    return {
      tokens: {
        accessToken,
        refreshToken: newRawToken,
        expiresIn: '15m',
      },
    };
  }
}
