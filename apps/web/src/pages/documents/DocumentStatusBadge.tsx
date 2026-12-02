import React from 'react';
import { Badge, BadgeVariant } from '../../components/common/Badge';

interface DocumentStatusBadgeProps {
  status: 'pending' | 'processing' | 'ready' | 'failed';
  stage?: 'parse' | 'chunk' | 'embed' | 'index' | 'completed' | 'failed';
  progress?: number;
}

export const DocumentStatusBadge: React.FC<DocumentStatusBadgeProps> = ({
  status,
  stage,
  progress,
}) => {
  const variantMap: Record<string, BadgeVariant> = {
    ready: 'success',
    processing: 'info',
    pending: 'warning',
    failed: 'danger',
  };

  const variant = variantMap[status] || 'default';

  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', gap: '0.25rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
        <Badge variant={variant}>
          {status === 'processing' && stage ? `${status} (${stage})` : status}
        </Badge>
        {status === 'processing' && typeof progress === 'number' && (
          <span style={{ fontSize: '0.75rem', color: '#6b7280', fontWeight: 500 }}>
            {progress}%
          </span>
        )}
      </div>

      {status === 'processing' && typeof progress === 'number' && (
        <div
          style={{
            width: '100px',
            height: '4px',
            backgroundColor: '#e5e7eb',
            borderRadius: '2px',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${Math.min(100, Math.max(0, progress))}%`,
              height: '100%',
              backgroundColor: '#2563eb',
              transition: 'width 0.3s ease',
            }}
          />
        </div>
      )}
    </div>
  );
};
