import { OrgRole, ApiKeyScope } from '@dewey/shared';

declare global {
  namespace Express {
    interface UserContext {
      id: string;
      email: string;
      orgId: string;
      role: OrgRole;
    }

    interface TenantContext {
      orgId: string;
      userId?: string;
      keyId?: string;
      role?: OrgRole;
      scopes?: ApiKeyScope[];
      authType: 'jwt' | 'api_key';
    }

    interface Request {
      id: string;
      user?: UserContext;
      tenant?: TenantContext;
    }
  }
}
