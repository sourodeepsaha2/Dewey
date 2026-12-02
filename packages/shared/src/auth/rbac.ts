export const ORG_ROLES = ['owner', 'admin', 'member', 'viewer'] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export const PERMISSIONS = [
  'org:delete',
  'org:update',
  'org:read',
  'members:manage',
  'members:read',
  'api_keys:create',
  'api_keys:read',
  'api_keys:delete',
  'docs:write',
  'docs:read',
  'chat:read',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/**
 * Role-Based Access Control Permission Matrix
 * Explicitly defines the capability mapping for each organization role.
 */
export const ROLE_PERMISSIONS: Record<OrgRole, readonly Permission[]> = {
  owner: [
    'org:delete',
    'org:update',
    'org:read',
    'members:manage',
    'members:read',
    'api_keys:create',
    'api_keys:read',
    'api_keys:delete',
    'docs:write',
    'docs:read',
    'chat:read',
  ],
  admin: [
    'org:update',
    'org:read',
    'members:manage',
    'members:read',
    'api_keys:create',
    'api_keys:read',
    'api_keys:delete',
    'docs:write',
    'docs:read',
    'chat:read',
  ],
  member: ['org:read', 'members:read', 'docs:write', 'docs:read', 'chat:read'],
  viewer: ['org:read', 'members:read', 'docs:read', 'chat:read'],
} as const;

/**
 * Checks whether an organization role grants a specific permission.
 */
export function hasPermission(role: OrgRole, permission: Permission): boolean {
  const allowed = ROLE_PERMISSIONS[role];
  return allowed ? allowed.includes(permission) : false;
}
