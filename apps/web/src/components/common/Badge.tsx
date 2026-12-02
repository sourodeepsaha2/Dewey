import React from 'react';

export type BadgeVariant = 'success' | 'warning' | 'danger' | 'info' | 'default';

interface BadgeProps {
  variant?: BadgeVariant;
  children: React.ReactNode;
}

export const Badge: React.FC<BadgeProps> = ({ variant = 'default', children }) => {
  const styles: Record<BadgeVariant, { bg: string; color: string; border: string }> = {
    success: { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
    warning: { bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
    danger: { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
    info: { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
    default: { bg: '#f3f4f6', color: '#374151', border: '#e5e7eb' },
  };

  const current = styles[variant];

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '0.125rem 0.5rem',
        borderRadius: '9999px',
        fontSize: '0.75rem',
        fontWeight: 500,
        backgroundColor: current.bg,
        color: current.color,
        border: `1px solid ${current.border}`,
      }}
    >
      {children}
    </span>
  );
};
