import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { ChatMessage, Citation } from '../../api/types';
import { CitationModal } from './CitationModal';
import { Button } from '../../components/common/Button';
import { EmptyState } from '../../components/common/EmptyState';
import {
  Send,
  Square,
  RotateCcw,
  Bot,
  User,
  Bookmark,
  Sparkles,
  AlertCircle,
} from 'lucide-react';

export const ChatPlaygroundPage: React.FC = () => {
  const { org } = useAuth();
  const orgId = org?.id || '';

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [selectedCitation, setSelectedCitation] = useState<Citation | null>(null);
  const [error, setError] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const query = input.trim();
    if (!query || isStreaming) return;

    setError(null);
    setInput('');

    const userMessageId = `usr-${Date.now()}`;
    const assistantMessageId = `ast-${Date.now()}`;

    const newMessages: ChatMessage[] = [
      ...messages,
      {
        id: userMessageId,
        role: 'user',
        content: query,
        timestamp: new Date().toISOString(),
      },
      {
        id: assistantMessageId,
        role: 'assistant',
        content: '',
        timestamp: new Date().toISOString(),
        isStreaming: true,
      },
    ];

    setMessages(newMessages);
    setIsStreaming(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    await api.chat.stream(query, {
      orgId,
      signal: controller.signal,
      onToken: token => {
        setMessages(prev =>
          prev.map(m =>
            m.id === assistantMessageId
              ? { ...m, content: m.content + token }
              : m,
          ),
        );
      },
      onCitation: citations => {
        setMessages(prev =>
          prev.map(m =>
            m.id === assistantMessageId
              ? { ...m, citations }
              : m,
          ),
        );
      },
      onError: err => {
        setError(err.message);
        setIsStreaming(false);
        setMessages(prev =>
          prev.map(m =>
            m.id === assistantMessageId
              ? { ...m, isStreaming: false }
              : m,
          ),
        );
      },
      onDone: () => {
        setIsStreaming(false);
        setMessages(prev =>
          prev.map(m =>
            m.id === assistantMessageId
              ? { ...m, isStreaming: false }
              : m,
          ),
        );
      },
    });
  };

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setIsStreaming(false);
    }
  };

  const handleClear = () => {
    setMessages([]);
    setError(null);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 120px)' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1rem',
          flexShrink: 0,
        }}
      >
        <div>
          <h1 style={{ margin: '0 0 0.25rem 0', fontSize: '1.5rem', color: '#111827', fontWeight: 700 }}>
            Chat Playground
          </h1>
          <p style={{ margin: 0, fontSize: '0.875rem', color: '#6b7280' }}>
            Streaming answers grounded strictly in your indexed documents with citations
          </p>
        </div>

        {messages.length > 0 && (
          <Button variant="outline" size="sm" onClick={handleClear} icon={<RotateCcw size={14} />}>
            New Session
          </Button>
        )}
      </div>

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
            padding: '0.75rem',
            borderRadius: '0.375rem',
            fontSize: '0.875rem',
            marginBottom: '1rem',
            flexShrink: 0,
          }}
        >
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Messages Scroll Area */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          backgroundColor: '#ffffff',
          borderRadius: '0.5rem',
          border: '1px solid #e5e7eb',
          padding: '1.5rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
        }}
      >
        {messages.length === 0 ? (
          <EmptyState
            icon={<Sparkles size={44} color="#3b82f6" />}
            title="Ask anything about your knowledge base"
            description="Responses are retrieved using Hybrid RRF (dense vector + lexical search) and streamed in real-time with verified citations."
          />
        ) : (
          messages.map(msg => (
            <div
              key={msg.id}
              style={{
                display: 'flex',
                gap: '0.75rem',
                alignItems: 'flex-start',
                alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
                maxWidth: '85%',
              }}
            >
              {msg.role === 'assistant' && (
                <div
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    backgroundColor: '#eff6ff',
                    color: '#2563eb',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Bot size={18} />
                </div>
              )}

              <div
                style={{
                  backgroundColor: msg.role === 'user' ? '#2563eb' : '#f9fafb',
                  color: msg.role === 'user' ? '#ffffff' : '#111827',
                  borderRadius: '0.5rem',
                  padding: '0.875rem 1.125rem',
                  fontSize: '0.9375rem',
                  lineHeight: '1.5',
                  boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
                  border: msg.role === 'user' ? 'none' : '1px solid #e5e7eb',
                }}
              >
                <div style={{ whiteSpace: 'pre-wrap' }}>{msg.content}</div>

                {msg.isStreaming && (
                  <span
                    style={{
                      display: 'inline-block',
                      width: '6px',
                      height: '14px',
                      backgroundColor: '#2563eb',
                      marginLeft: '4px',
                      verticalAlign: 'middle',
                      animation: 'dewey-blink 1s infinite',
                    }}
                  />
                )}

                {/* Clickable Citations */}
                {msg.citations && msg.citations.length > 0 && (
                  <div
                    style={{
                      marginTop: '0.875rem',
                      paddingTop: '0.75rem',
                      borderTop: '1px solid #e5e7eb',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.375rem',
                    }}
                  >
                    <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#6b7280' }}>
                      Verified Sources:
                    </div>
                    <div style={{ display: 'flex', gap: '0.375rem', flexWrap: 'wrap' }}>
                      {msg.citations.map(cit => (
                        <button
                          key={cit.chunkId}
                          type="button"
                          onClick={() => setSelectedCitation(cit)}
                          data-testid={`citation-${cit.sourceNumber}`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                            backgroundColor: '#eff6ff',
                            color: '#1d4ed8',
                            border: '1px solid #bfdbfe',
                            borderRadius: '0.25rem',
                            padding: '0.25rem 0.5rem',
                            fontSize: '0.75rem',
                            fontWeight: 500,
                            cursor: 'pointer',
                            transition: 'all 0.15s ease',
                          }}
                          onMouseOver={e => (e.currentTarget.style.backgroundColor = '#dbeafe')}
                          onMouseOut={e => (e.currentTarget.style.backgroundColor = '#eff6ff')}
                        >
                          <Bookmark size={12} />
                          <span>
                            [{cit.sourceNumber}] {cit.documentTitle}
                            {cit.page ? ` (p. ${cit.page})` : ''}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {msg.role === 'user' && (
                <div
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    backgroundColor: '#e5e7eb',
                    color: '#4b5563',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <User size={18} />
                </div>
              )}
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Form */}
      <form
        onSubmit={handleSend}
        style={{
          marginTop: '1rem',
          display: 'flex',
          gap: '0.5rem',
          flexShrink: 0,
        }}
      >
        <input
          type="text"
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder="Ask a question about your indexed knowledge..."
          disabled={isStreaming}
          style={{
            flex: 1,
            padding: '0.75rem 1rem',
            borderRadius: '0.5rem',
            border: '1px solid #d1d5db',
            fontSize: '0.9375rem',
            outline: 'none',
            backgroundColor: '#ffffff',
          }}
        />

        {isStreaming ? (
          <Button type="button" variant="danger" size="lg" onClick={handleStop} icon={<Square size={16} />}>
            Stop
          </Button>
        ) : (
          <Button type="submit" variant="primary" size="lg" disabled={!input.trim()} icon={<Send size={16} />}>
            Send
          </Button>
        )}
      </form>

      {/* Citation Details Modal */}
      <CitationModal citation={selectedCitation} onClose={() => setSelectedCitation(null)} />

      <style>{`
        @keyframes dewey-blink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0; }
        }
      `}</style>
    </div>
  );
};
