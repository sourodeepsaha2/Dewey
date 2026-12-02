import React, { useState } from 'react';
import { Modal } from '../../components/common/Modal';
import { Button } from '../../components/common/Button';
import { api } from '../../api/client';
import { Key, Copy, Check, AlertTriangle, AlertCircle } from 'lucide-react';

interface CreateApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  orgId: string;
  onSuccess: () => void;
}

export const CreateApiKeyModal: React.FC<CreateApiKeyModalProps> = ({
  isOpen,
  onClose,
  orgId,
  onSuccess,
}) => {
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<('chat:read' | 'docs:write' | 'docs:read')[]>(['chat:read']);
  const [expiresInDays, setExpiresInDays] = useState('90');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Copy once raw key state
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleScopeToggle = (scope: 'chat:read' | 'docs:write' | 'docs:read') => {
    if (scopes.includes(scope)) {
      if (scopes.length > 1) {
        setScopes(scopes.filter(s => s !== scope));
      }
    } else {
      setScopes([...scopes, scope]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const expiresAt =
        expiresInDays === 'never'
          ? undefined
          : new Date(Date.now() + parseInt(expiresInDays, 10) * 86400 * 1000).toISOString();

      const res = await api.apiKeys.create(orgId, {
        name: name.trim(),
        scopes,
        expiresAt,
      });

      setCreatedKey(res.key);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create API key');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopy = () => {
    if (createdKey) {
      navigator.clipboard.writeText(createdKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleModalClose = () => {
    setCreatedKey(null);
    setName('');
    setScopes(['chat:read']);
    setCopied(false);
    setError(null);
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleModalClose} title="Create New API Key">
      {createdKey ? (
        <div>
          <div
            style={{
              backgroundColor: '#fffbeb',
              border: '1px solid #fde68a',
              borderRadius: '0.375rem',
              padding: '0.875rem',
              marginBottom: '1.25rem',
              display: 'flex',
              gap: '0.75rem',
              alignItems: 'flex-start',
            }}
          >
            <AlertTriangle size={20} color="#b45309" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <div style={{ fontWeight: 600, color: '#92400e', fontSize: '0.875rem' }}>
                Copy your secret key now!
              </div>
              <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.8125rem', color: '#b45309' }}>
                For security reasons, this raw key will <strong>never be shown again</strong>. Store it
                in a secure location.
              </p>
            </div>
          </div>

          <div style={{ marginBottom: '1.5rem' }}>
            <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 500, color: '#374151', marginBottom: '0.375rem' }}>
              Secret API Key
            </label>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                backgroundColor: '#f3f4f6',
                border: '1px solid #d1d5db',
                borderRadius: '0.375rem',
                padding: '0.5rem 0.75rem',
              }}
            >
              <code
                data-testid="raw-api-key"
                style={{
                  fontFamily: 'monospace',
                  fontSize: '0.875rem',
                  color: '#111827',
                  wordBreak: 'break-all',
                  flex: 1,
                }}
              >
                {createdKey}
              </code>
              <Button
                variant={copied ? 'secondary' : 'primary'}
                size="sm"
                onClick={handleCopy}
                icon={copied ? <Check size={14} color="#047857" /> : <Copy size={14} />}
              >
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button variant="primary" onClick={handleModalClose}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {error && (
            <div
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#b91c1c',
                padding: '0.625rem',
                borderRadius: '0.375rem',
                fontSize: '0.875rem',
              }}
            >
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 500, color: '#374151', marginBottom: '0.25rem' }}>
              Key Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Production Ingestion Service"
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem',
                borderRadius: '0.375rem',
                border: '1px solid #d1d5db',
                fontSize: '0.875rem',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 500, color: '#374151', marginBottom: '0.375rem' }}>
              Access Scopes
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
              {(['chat:read', 'docs:write', 'docs:read'] as const).map(scope => (
                <label
                  key={scope}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    fontSize: '0.875rem',
                    color: '#374151',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={scopes.includes(scope)}
                    onChange={() => handleScopeToggle(scope)}
                  />
                  <span>
                    <code>{scope}</code>{' '}
                    {scope === 'chat:read'
                      ? '— Access /v1/chat streaming'
                      : scope === 'docs:write'
                        ? '— Ingest & delete documents'
                        : '— Read documents & chunks'}
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 500, color: '#374151', marginBottom: '0.25rem' }}>
              Expiration
            </label>
            <select
              value={expiresInDays}
              onChange={e => setExpiresInDays(e.target.value)}
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem',
                borderRadius: '0.375rem',
                border: '1px solid #d1d5db',
                fontSize: '0.875rem',
                boxSizing: 'border-box',
                backgroundColor: '#ffffff',
              }}
            >
              <option value="30">30 Days</option>
              <option value="90">90 Days (Recommended)</option>
              <option value="365">1 Year</option>
              <option value="never">No Expiry</option>
            </select>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
            <Button type="button" variant="outline" onClick={handleModalClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting} icon={<Key size={16} />}>
              Create Key
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};
