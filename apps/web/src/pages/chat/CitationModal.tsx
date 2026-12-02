import React from 'react';
import { Modal } from '../../components/common/Modal';
import { Button } from '../../components/common/Button';
import { Citation } from '../../api/types';
import { FileText, Hash, Bookmark } from 'lucide-react';

interface CitationModalProps {
  citation: Citation | null;
  onClose: () => void;
}

export const CitationModal: React.FC<CitationModalProps> = ({ citation, onClose }) => {
  if (!citation) return null;

  return (
    <Modal
      isOpen={!!citation}
      onClose={onClose}
      title={`Citation Details — Source [${citation.sourceNumber}]`}
      maxWidth="500px"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.75rem', backgroundColor: '#f9fafb', borderRadius: '0.375rem' }}>
          <FileText size={24} color="#2563eb" style={{ flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: '0.75rem', color: '#6b7280', textTransform: 'uppercase', fontWeight: 600 }}>
              Document Title
            </div>
            <div style={{ fontSize: '0.9375rem', fontWeight: 600, color: '#111827' }}>
              {citation.documentTitle}
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
          <div style={{ padding: '0.75rem', border: '1px solid #e5e7eb', borderRadius: '0.375rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.75rem', color: '#6b7280', marginBottom: '0.25rem' }}>
              <Bookmark size={14} />
              <span>Page Number</span>
            </div>
            <div style={{ fontSize: '0.875rem', fontWeight: 600, color: '#111827' }}>
              {citation.page ? `Page ${citation.page}` : 'N/A'}
            </div>
          </div>

          <div style={{ padding: '0.75rem', border: '1px solid #e5e7eb', borderRadius: '0.375rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.75rem', color: '#6b7280', marginBottom: '0.25rem' }}>
              <Hash size={14} />
              <span>Source Rank</span>
            </div>
            <div style={{ fontSize: '0.875rem', fontWeight: 600, color: '#111827' }}>
              #{citation.sourceNumber} in RRF
            </div>
          </div>
        </div>

        <div style={{ padding: '0.75rem', backgroundColor: '#f3f4f6', borderRadius: '0.375rem' }}>
          <div style={{ fontSize: '0.75rem', color: '#6b7280', marginBottom: '0.25rem' }}>
            Chunk Reference Identifier
          </div>
          <code style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: '#374151', wordBreak: 'break-all' }}>
            {citation.chunkId}
          </code>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
};
