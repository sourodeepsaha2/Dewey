import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, Organization, OrgRole, LoginResponse } from '../api/types';
import { api } from '../api/client';

interface AuthContextType {
  user: User | null;
  org: Organization | null;
  token: string | null;
  role: OrgRole | null;
  isAuthenticated: boolean;
  canUpload: boolean;
  canManageKeys: boolean;
  login: (data: LoginResponse) => void;
  logout: () => void;
  switchOrg: (org: Organization) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function safeParseStorage<T>(key: string): T | null {
  try {
    const saved = localStorage.getItem(key);
    if (!saved || saved === 'undefined' || saved === 'null') return null;
    return JSON.parse(saved) as T;
  } catch {
    localStorage.removeItem(key);
    return null;
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => safeParseStorage<User>('dewey_user'));

  const [org, setOrg] = useState<Organization | null>(() =>
    safeParseStorage<Organization>('dewey_org'),
  );

  const [token, setTokenState] = useState<string | null>(() => {
    const saved = localStorage.getItem('dewey_access_token');
    return saved && saved !== 'undefined' && saved !== 'null' ? saved : null;
  });

  useEffect(() => {
    api.setToken(token);
  }, [token]);

  const login = (
    data: LoginResponse & { tokens?: { accessToken?: string; refreshToken?: string } },
  ) => {
    const accessToken = data.accessToken || data.tokens?.accessToken || '';
    const refreshToken = data.refreshToken || data.tokens?.refreshToken || '';

    setUser(data.user);
    setOrg(data.org);
    setTokenState(accessToken || null);

    localStorage.setItem('dewey_user', JSON.stringify(data.user));
    localStorage.setItem('dewey_org', JSON.stringify(data.org));
    if (accessToken) {
      localStorage.setItem('dewey_access_token', accessToken);
    }
    if (refreshToken) {
      localStorage.setItem('dewey_refresh_token', refreshToken);
    }
    api.setToken(accessToken || null);
  };

  const logout = () => {
    setUser(null);
    setOrg(null);
    setTokenState(null);

    localStorage.removeItem('dewey_user');
    localStorage.removeItem('dewey_org');
    localStorage.removeItem('dewey_access_token');
    localStorage.removeItem('dewey_refresh_token');
    api.setToken(null);
  };

  const switchOrg = (newOrg: Organization) => {
    setOrg(newOrg);
    localStorage.setItem('dewey_org', JSON.stringify(newOrg));
  };

  const role: OrgRole | null = org?.role ?? null;

  // RBAC permissions according to Acceptance Criteria:
  // "A viewer role cannot see upload or key management actions."
  const canUpload = role !== null && role !== 'viewer';
  const canManageKeys = role !== null && (role === 'owner' || role === 'admin');

  return (
    <AuthContext.Provider
      value={{
        user,
        org,
        token,
        role,
        isAuthenticated: !!token && !!user,
        canUpload,
        canManageKeys,
        login,
        logout,
        switchOrg,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
