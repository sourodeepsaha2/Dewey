import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { LogOut, User as UserIcon } from 'lucide-react';
import { Badge } from '../common/Badge';

export const Navbar: React.FC = () => {
  const { user, org, role, logout } = useAuth();

  return (
    <header
      style={{
        height: '60px',
        backgroundColor: '#ffffff',
        borderBottom: '1px solid #e5e7eb',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 1.5rem',
        position: 'sticky',
        top: 0,
        zIndex: 100,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <div
            style={{
              width: '28px',
              height: '28px',
              backgroundColor: '#2563eb',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: '1rem',
            }}
          >
            D
          </div>
          <span style={{ fontSize: '1.125rem', fontWeight: 700, color: '#111827' }}>
            Dewey
          </span>
          <span style={{ fontSize: '0.75rem', color: '#6b7280', marginLeft: '0.25rem' }}>
            v0.1.0
          </span>
        </div>

        {org && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              backgroundColor: '#f3f4f6',
              padding: '0.25rem 0.625rem',
              borderRadius: '0.375rem',
              fontSize: '0.8125rem',
              color: '#374151',
              fontWeight: 500,
            }}
          >
            <span>{org.name}</span>
            {role && (
              <Badge variant={role === 'viewer' ? 'default' : role === 'owner' ? 'success' : 'info'}>
                {role}
              </Badge>
            )}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
        {user && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.875rem', color: '#4b5563' }}>
            <UserIcon size={16} />
            <span>{user.name || user.email}</span>
          </div>
        )}

        <button
          onClick={logout}
          title="Sign out"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.375rem',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: '#6b7280',
            fontSize: '0.875rem',
            padding: '0.375rem 0.5rem',
            borderRadius: '0.375rem',
            transition: 'color 0.15s ease',
          }}
          onMouseOver={e => (e.currentTarget.style.color = '#dc2626')}
          onMouseOut={e => (e.currentTarget.style.color = '#6b7280')}
        >
          <LogOut size={16} />
          <span>Sign Out</span>
        </button>
      </div>
    </header>
  );
};
