import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { DocumentStatusBadge } from './DocumentStatusBadge';
import { DocumentUploadModal } from './DocumentUploadModal';
import { Button } from '../../components/common/Button';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { EmptyState } from '../../components/common/EmptyState';
import { Plus, Trash2, FileText, RefreshCw, AlertCircle } from 'lucide-react';

export const DocumentsPage: React.FC = () => {
  const { org, canUpload } = useAuth();
  const [isUploadOpen, setIsUploadOpen] = useState(false);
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
    queryKey: ['documents', orgId],
    queryFn: () => api.documents.list(orgId),
    enabled: !!orgId,
    refetchInterval: queryData => {
      // Poll every 2 seconds if any document is in pending or processing state
      const docs = queryData?.state.data?.documents || [];
      const hasInFlight = docs.some(d => d.status === 'pending' || d.status === 'processing');
      return hasInFlight ? 2000 : false;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (docId: string) => api.documents.delete(orgId, docId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['documents', orgId] });
    },
  });

  const documents = data?.documents || [];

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
            Knowledge Documents
          </h1>
          <p style={{ margin: 0, fontSize: '0.875rem', color: '#6b7280' }}>
            Manage parsed and embedded documents indexed for your organization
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

          {/* CRITICAL ACCEPTANCE CRITERIA: A viewer role cannot see upload actions */}
          {canUpload && (
            <Button
              variant="primary"
              size="md"
              data-testid="upload-document-btn"
              onClick={() => setIsUploadOpen(true)}
              icon={<Plus size={16} />}
            >
              Upload Document
            </Button>
          )}
        </div>
      </div>

      {isLoading ? (
        <LoadingSpinner size="lg" text="Loading organization documents..." />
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
          <span>{error instanceof Error ? error.message : 'Failed to load documents'}</span>
          <Button variant="secondary" size="sm" onClick={() => refetch()} style={{ marginLeft: 'auto' }}>
            Retry
          </Button>
        </div>
      ) : documents.length === 0 ? (
        <EmptyState
          icon={<FileText size={48} />}
          title="No documents uploaded yet"
          description="Upload PDF, DOCX, TXT files or index web pages to begin generating grounded AI answers."
          action={
            canUpload ? (
              <Button variant="primary" size="md" onClick={() => setIsUploadOpen(true)} icon={<Plus size={16} />}>
                Upload First Document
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
                <th style={{ padding: '0.75rem 1.25rem', fontWeight: 600 }}>Title & Source</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Format</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Status & Pipeline</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Uploaded</th>
                {canUpload && <th style={{ padding: '0.75rem 1.25rem', fontWeight: 600, textAlign: 'right' }}>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {documents.map(doc => (
                <tr key={doc.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                  <td style={{ padding: '0.875rem 1.25rem' }}>
                    <div style={{ fontWeight: 500, color: '#111827' }}>{doc.title}</div>
                    {doc.sourceUri && (
                      <div style={{ fontSize: '0.75rem', color: '#6b7280', maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {doc.sourceUri}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '0.875rem 1rem', color: '#6b7280' }}>
                    {doc.mimeType ? doc.mimeType.split('/').pop()?.toUpperCase() : 'TXT'}
                  </td>
                  <td style={{ padding: '0.875rem 1rem' }}>
                    <DocumentStatusBadge status={doc.status} stage={doc.stage} progress={doc.progress} />
                  </td>
                  <td style={{ padding: '0.875rem 1rem', color: '#6b7280', fontSize: '0.8125rem' }}>
                    {new Date(doc.createdAt).toLocaleDateString()}
                  </td>
                  {canUpload && (
                    <td style={{ padding: '0.875rem 1.25rem', textAlign: 'right' }}>
                      <button
                        onClick={() => deleteMutation.mutate(doc.id)}
                        disabled={deleteMutation.isPending}
                        title="Delete document"
                        data-testid={`delete-doc-${doc.id}`}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#9ca3af',
                          cursor: 'pointer',
                          padding: '0.25rem',
                          borderRadius: '0.25rem',
                          transition: 'color 0.15s ease',
                        }}
                        onMouseOver={e => (e.currentTarget.style.color = '#dc2626')}
                        onMouseOut={e => (e.currentTarget.style.color = '#9ca3af')}
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {canUpload && (
        <DocumentUploadModal
          isOpen={isUploadOpen}
          onClose={() => setIsUploadOpen(false)}
          orgId={orgId}
          onSuccess={() => {
            queryClient.invalidateQueries({ queryKey: ['documents', orgId] });
          }}
        />
      )}
    </div>
  );
};
