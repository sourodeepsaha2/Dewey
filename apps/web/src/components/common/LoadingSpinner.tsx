import React from 'react';

export const LoadingSpinner: React.FC<{ size?: 'sm' | 'md' | 'lg'; text?: string }> = ({
  size = 'md',
  text,
}) => {
  const sizePx = size === 'sm' ? '16px' : size === 'lg' ? '36px' : '24px';
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.5rem',
        padding: '1.5rem',
        color: '#6b7280',
      }}
    >
      <div
        role="status"
        aria-label="Loading"
        style={{
          width: sizePx,
          height: sizePx,
          border: '3px solid #e5e7eb',
          borderTopColor: '#3b82f6',
          borderRadius: '50%',
          animation: 'dewey-spin 0.8s linear infinite',
        }}
      />
      {text && <span style={{ fontSize: '0.875rem' }}>{text}</span>}
      <style>{`
        @keyframes dewey-spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
};
