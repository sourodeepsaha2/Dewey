import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { CreateApiKeyModal } from './CreateApiKeyModal';
import { Button } from '../../components/common/Button';
import { Badge } from '../../components/common/Badge';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { EmptyState } from '../../components/common/EmptyState';
import { Plus, Key, Trash2, RefreshCw, AlertCircle, ShieldAlert } from 'lucide-react';

export const ApiKeysPage: React.FC = () => {
  const { org, canManageKeys } = useAuth();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const queryClient = useQueryClient();

  const orgId = org?.id || '';

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ['apiKeys', orgId],
    queryFn: () => api.apiKeys.list(orgId),
    enabled: !!orgId,
  });

  const revokeMutation = useMutation({
    mutationFn: (keyId: string) => api.apiKeys.revoke(orgId, keyId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['apiKeys', orgId] });
    },
  });

  const apiKeys = data?.apiKeys || [];

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <h1 style={{ margin: '0 0 0.25rem 0', fontSize: '1.5rem', color: '#111827', fontWeight: 700 }}>
            API Keys & Authentication
          </h1>
          <p style={{ margin: 0, fontSize: '0.875rem', color: '#6b7280' }}>
            Manage scope-restricted API keys for client apps and background workers
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <Button
            variant="outline"
            size="md"
            onClick={() => refetch()}
            disabled={isFetching}
            icon={<RefreshCw size={14} style={{ animation: isFetching ? 'dewey-spin 1s linear infinite' : 'none' }} />}
          >
            Refresh
          </Button>

          {/* CRITICAL ACCEPTANCE CRITERIA: A viewer role cannot see key management actions */}
          {canManageKeys && (
            <Button
              variant="primary"
              size="md"
              data-testid="create-api-key-btn"
              onClick={() => setIsCreateOpen(true)}
              icon={<Plus size={16} />}
            >
              Create API Key
            </Button>
          )}
        </div>
      </div>

      {!canManageKeys && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            backgroundColor: '#f3f4f6',
            border: '1px solid #e5e7eb',
            color: '#4b5563',
            padding: '0.75rem 1rem',
            borderRadius: '0.375rem',
            fontSize: '0.875rem',
            marginBottom: '1.25rem',
          }}
        >
          <ShieldAlert size={18} color="#6b7280" />
          <span>
            You have <strong>Viewer</strong> access in this organization. API key creation and revocation
            are restricted to Owners and Admins.
          </span>
        </div>
      )}

      {isLoading ? (
        <LoadingSpinner size="lg" text="Loading organization API keys..." />
      ) : isError ? (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#b91c1c',
            padding: '1rem',
            borderRadius: '0.5rem',
            margin: '1rem 0',
          }}
        >
          <AlertCircle size={20} />
          <span>{error instanceof Error ? error.message : 'Failed to load API keys'}</span>
          <Button variant="secondary" size="sm" onClick={() => refetch()} style={{ marginLeft: 'auto' }}>
            Retry
          </Button>
        </div>
      ) : apiKeys.length === 0 ? (
        <EmptyState
          icon={<Key size={48} />}
          title="No API keys configured"
          description="Create API keys with specific scopes to authenticate your SDKs, applications, or chat widgets."
          action={
            canManageKeys ? (
              <Button variant="primary" size="md" onClick={() => setIsCreateOpen(true)} icon={<Plus size={16} />}>
                Create API Key
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '0.5rem',
            border: '1px solid #e5e7eb',
            overflow: 'hidden',
            boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.05)',
          }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
            <thead>
              <tr style={{ backgroundColor: '#f9fafb', borderBottom: '1px solid #e5e7eb', color: '#4b5563' }}>
                <th style={{ padding: '0.75rem 1.25rem', fontWeight: 600 }}>Name & Prefix</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Scopes</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Status</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Created</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Last Used</th>
                {canManageKeys && <th style={{ padding: '0.75rem 1.25rem', fontWeight: 600, textAlign: 'right' }}>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {apiKeys.map(key => {
                const isRevoked = !!key.revokedAt;
                const isExpired = key.expiresAt ? new Date(key.expiresAt) < new Date() : false;

                return (
                  <tr key={key.id} style={{ borderBottom: '1px solid #f3f4f6', opacity: isRevoked ? 0.6 : 1 }}>
                    <td style={{ padding: '0.875rem 1.25rem' }}>
                      <div style={{ fontWeight: 500, color: '#111827' }}>{key.name}</div>
                      <code style={{ fontSize: '0.75rem', color: '#6b7280', fontFamily: 'monospace' }}>
                        rag_live_{key.prefix}••••••••
                      </code>
                    </td>
                    <td style={{ padding: '0.875rem 1rem' }}>
                      <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                        {key.scopes.map(scope => (
                          <Badge key={scope} variant="default">
                            {scope}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td style={{ padding: '0.875rem 1rem' }}>
                      {isRevoked ? (
                        <Badge variant="danger">Revoked</Badge>
                      ) : isExpired ? (
                        <Badge variant="warning">Expired</Badge>
                      ) : (
                        <Badge variant="success">Active</Badge>
                      )}
                    </td>
                    <td style={{ padding: '0.875rem 1rem', color: '#6b7280', fontSize: '0.8125rem' }}>
                      {new Date(key.createdAt).toLocaleDateString()}
                    </td>
                    <td style={{ padding: '0.875rem 1rem', color: '#6b7280', fontSize: '0.8125rem' }}>
                      {key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleDateString() : 'Never'}
                    </td>
                    {canManageKeys && (
                      <td style={{ padding: '0.875rem 1.25rem', textAlign: 'right' }}>
                        {!isRevoked && (
                          <Button
                            variant="ghost"
                            size="sm"
                            data-testid={`revoke-key-${key.id}`}
                            onClick={() => revokeMutation.mutate(key.id)}
                            disabled={revokeMutation.isPending}
                            style={{ color: '#dc2626' }}
                            icon={<Trash2 size={14} />}
                          >
                            Revoke
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {canManageKeys && (
        <CreateApiKeyModal
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          orgId={orgId}
          onSuccess={() => {
            queryClient.invalidateQueries({ queryKey: ['apiKeys', orgId] });
          }}
        />
      )}
    </div>
  );
};
