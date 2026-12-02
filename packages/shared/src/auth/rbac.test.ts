import { hasPermission, ROLE_PERMISSIONS, OrgRole, Permission } from './rbac';

describe('RBAC Permission Matrix', () => {
  it('grants owner all organizational and data permissions', () => {
    const ownerPermissions = ROLE_PERMISSIONS.owner;
    expect(hasPermission('owner', 'org:delete')).toBe(true);
    expect(hasPermission('owner', 'org:update')).toBe(true);
    expect(hasPermission('owner', 'api_keys:create')).toBe(true);
    expect(hasPermission('owner', 'docs:write')).toBe(true);
    expect(ownerPermissions.length).toBe(11);
  });

  it('prohibits admin from deleting the organization, but allows updating and managing keys', () => {
    expect(hasPermission('admin', 'org:delete')).toBe(false);
    expect(hasPermission('admin', 'org:update')).toBe(true);
    expect(hasPermission('admin', 'api_keys:create')).toBe(true);
    expect(hasPermission('admin', 'docs:write')).toBe(true);
  });

  it('restricts member to reading org data and writing/reading documents', () => {
    expect(hasPermission('member', 'org:delete')).toBe(false);
    expect(hasPermission('member', 'org:update')).toBe(false);
    expect(hasPermission('member', 'api_keys:create')).toBe(false);
    expect(hasPermission('member', 'docs:write')).toBe(true);
    expect(hasPermission('member', 'docs:read')).toBe(true);
  });

  it('strictly limits viewer to read-only capabilities', () => {
    expect(hasPermission('viewer', 'docs:write')).toBe(false);
    expect(hasPermission('viewer', 'api_keys:create')).toBe(false);
    expect(hasPermission('viewer', 'docs:read')).toBe(true);
    expect(hasPermission('viewer', 'chat:read')).toBe(true);
  });

  it('returns false for unrecognized roles or permissions', () => {
    expect(hasPermission('unknown' as OrgRole, 'docs:read')).toBe(false);
    expect(hasPermission('member', 'nonexistent:action' as Permission)).toBe(false);
  });
});
