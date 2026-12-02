import React from 'react';

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, description, action }) => {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '3rem 1.5rem',
        textAlign: 'center',
        backgroundColor: '#ffffff',
        borderRadius: '0.5rem',
        border: '1px dashed #d1d5db',
        margin: '1rem 0',
      }}
    >
      {icon && <div style={{ color: '#9ca3af', marginBottom: '1rem' }}>{icon}</div>}
      <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.125rem', color: '#111827', fontWeight: 600 }}>
        {title}
      </h3>
      <p style={{ margin: '0 0 1.25rem 0', fontSize: '0.875rem', color: '#6b7280', maxWidth: '400px' }}>
        {description}
      </p>
      {action && <div>{action}</div>}
    </div>
  );
};
