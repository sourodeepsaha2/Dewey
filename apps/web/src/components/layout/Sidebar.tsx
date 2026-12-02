import React from 'react';
import { NavLink } from 'react-router-dom';
import { MessageSquare, FileText, Key, BarChart3, HelpCircle } from 'lucide-react';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
}

const navItems: NavItem[] = [
  { to: '/chat', label: 'Playground', icon: <MessageSquare size={18} /> },
  { to: '/documents', label: 'Documents', icon: <FileText size={18} /> },
  { to: '/api-keys', label: 'API Keys', icon: <Key size={18} /> },
  { to: '/usage', label: 'Usage & Cost', icon: <BarChart3 size={18} /> },
];

export const Sidebar: React.FC = () => {
  return (
    <aside
      style={{
        width: '230px',
        backgroundColor: '#ffffff',
        borderRight: '1px solid #e5e7eb',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '1rem 0',
      }}
    >
      <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', padding: '0 0.75rem' }}>
        {navItems.map(item => (
          <NavLink
            key={item.to}
            to={item.to}
            style={({ isActive }) => ({
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              padding: '0.625rem 0.75rem',
              borderRadius: '0.375rem',
              fontSize: '0.875rem',
              fontWeight: 500,
              textDecoration: 'none',
              color: isActive ? '#2563eb' : '#4b5563',
              backgroundColor: isActive ? '#eff6ff' : 'transparent',
              transition: 'all 0.15s ease',
            })}
          >
            {item.icon}
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div style={{ padding: '0 0.75rem' }}>
        <a
          href="/v1/docs"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.5rem 0.75rem',
            borderRadius: '0.375rem',
            fontSize: '0.8125rem',
            color: '#6b7280',
            textDecoration: 'none',
          }}
        >
          <HelpCircle size={16} />
          <span>API Documentation</span>
        </a>
      </div>
    </aside>
  );
};
