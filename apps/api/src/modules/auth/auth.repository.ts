import { Pool, PoolClient } from 'pg';
import { getPool, OrgRole } from '@dewey/shared';

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface OrgRow {
  id: string;
  name: string;
  slug: string;
  created_at: string;
  updated_at: string;
}

export interface MembershipRow {
  id: string;
  user_id: string;
  org_id: string;
  role: OrgRole;
  created_at: string;
  updated_at: string;
}

export interface UserOrgRow {
  org_id: string;
  org_name: string;
  org_slug: string;
  role: OrgRole;
}

export interface RefreshTokenRow {
  id: string;
  user_id: string;
  org_id: string;
  token_hash: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}

export interface IAuthRepository {
  findUserByEmail(email: string, client?: PoolClient): Promise<UserRow | null>;
  findUserById(id: string, client?: PoolClient): Promise<UserRow | null>;
  findOrgBySlug(slug: string, client?: PoolClient): Promise<OrgRow | null>;
  findOrgById(id: string, client?: PoolClient): Promise<OrgRow | null>;
  createUser(
    email: string,
    passwordHash: string,
    name: string,
    client?: PoolClient,
  ): Promise<UserRow>;
  createOrg(name: string, slug: string, client?: PoolClient): Promise<OrgRow>;
  createMembership(
    userId: string,
    orgId: string,
    role: OrgRole,
    client: PoolClient,
  ): Promise<MembershipRow>;
  getUserOrganizations(userId: string): Promise<UserOrgRow[]>;
  createRefreshToken(
    userId: string,
    orgId: string,
    tokenHash: string,
    expiresAt: Date,
    client: PoolClient,
  ): Promise<void>;
  findActiveRefreshToken(tokenHash: string): Promise<RefreshTokenRow | null>;
  revokeRefreshToken(id: string, client: PoolClient): Promise<void>;
}

export class AuthRepository implements IAuthRepository {
  constructor(private readonly pool: Pool = getPool()) {}

  private getExecutor(client?: PoolClient): Pool | PoolClient {
    return client || this.pool;
  }

  public async findUserByEmail(email: string, client?: PoolClient): Promise<UserRow | null> {
    const res = await this.getExecutor(client).query<UserRow>(
      'SELECT id, email, password_hash, name, created_at, updated_at FROM users WHERE email = $1',
      [email.toLowerCase().trim()],
    );
    return res.rows[0] ?? null;
  }

  public async findUserById(id: string, client?: PoolClient): Promise<UserRow | null> {
    const res = await this.getExecutor(client).query<UserRow>(
      'SELECT id, email, password_hash, name, created_at, updated_at FROM users WHERE id = $1',
      [id],
    );
    return res.rows[0] ?? null;
  }

  public async findOrgBySlug(slug: string, client?: PoolClient): Promise<OrgRow | null> {
    const res = await this.getExecutor(client).query<OrgRow>(
      'SELECT id, name, slug, created_at, updated_at FROM organizations WHERE slug = $1',
      [slug.toLowerCase().trim()],
    );
    return res.rows[0] ?? null;
  }

  public async findOrgById(id: string, client?: PoolClient): Promise<OrgRow | null> {
    const res = await this.getExecutor(client).query<OrgRow>(
      'SELECT id, name, slug, created_at, updated_at FROM organizations WHERE id = $1',
      [id],
    );
    return res.rows[0] ?? null;
  }

  public async createUser(
    email: string,
    passwordHash: string,
    name: string,
    client?: PoolClient,
  ): Promise<UserRow> {
    const res = await this.getExecutor(client).query<UserRow>(
      `INSERT INTO users (email, password_hash, name)
       VALUES ($1, $2, $3)
       RETURNING id, email, password_hash, name, created_at, updated_at`,
      [email.toLowerCase().trim(), passwordHash, name.trim()],
    );
    const row = res.rows[0];
    if (!row) throw new Error('Failed to create user');
    return row;
  }

  public async createOrg(name: string, slug: string, client?: PoolClient): Promise<OrgRow> {
    const res = await this.getExecutor(client).query<OrgRow>(
      `INSERT INTO organizations (name, slug)
       VALUES ($1, $2)
       RETURNING id, name, slug, created_at, updated_at`,
      [name.trim(), slug.toLowerCase().trim()],
    );
    const row = res.rows[0];
    if (!row) throw new Error('Failed to create organization');
    return row;
  }

  public async createMembership(
    userId: string,
    orgId: string,
    role: OrgRole,
    client: PoolClient,
  ): Promise<MembershipRow> {
    const res = await client.query<MembershipRow>(
      `INSERT INTO memberships (user_id, org_id, role)
       VALUES ($1, $2, $3)
       RETURNING id, user_id, org_id, role, created_at, updated_at`,
      [userId, orgId, role],
    );
    const row = res.rows[0];
    if (!row) throw new Error('Failed to create membership');
    return row;
  }

  public async getUserOrganizations(userId: string): Promise<UserOrgRow[]> {
    const res = await this.pool.query<UserOrgRow>(
      'SELECT org_id, org_name, org_slug, role FROM get_user_organizations($1)',
      [userId],
    );
    return res.rows;
  }

  public async createRefreshToken(
    userId: string,
    orgId: string,
    tokenHash: string,
    expiresAt: Date,
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `INSERT INTO refresh_tokens (user_id, org_id, token_hash, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [userId, orgId, tokenHash, expiresAt],
    );
  }

  public async findActiveRefreshToken(tokenHash: string): Promise<RefreshTokenRow | null> {
    const res = await this.pool.query<RefreshTokenRow>(
      'SELECT id, user_id, org_id, token_hash, expires_at, revoked_at, created_at FROM find_active_refresh_token($1)',
      [tokenHash],
    );
    return res.rows[0] ?? null;
  }

  public async revokeRefreshToken(id: string, client: PoolClient): Promise<void> {
    await client.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1', [id]);
  }
}
