import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { EmptyState } from '../../components/common/EmptyState';
import { Button } from '../../components/common/Button';
import {
  DollarSign,
  Cpu,
  Zap,
  BarChart2,
  RefreshCw,
  AlertCircle,
  Calendar,
} from 'lucide-react';

export const UsagePage: React.FC = () => {
  const { org } = useAuth();
  const [days, setDays] = useState('30');
  const orgId = org?.id || '';

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ['usage', orgId, days],
    queryFn: () => api.usage.get(orgId, parseInt(days, 10)),
    enabled: !!orgId,
  });

  const summary = data?.summary || {
    totalTokens: 0,
    promptTokens: 0,
    completionTokens: 0,
    estimatedCostUsd: 0,
    cacheHitRate: 0,
    totalRequests: 0,
  };

  const daily = data?.daily || [];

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
            Usage & Billing Analytics
          </h1>
          <p style={{ margin: 0, fontSize: '0.875rem', color: '#6b7280' }}>
            Real-time token consumption, LLM costs, and semantic cache performance
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', backgroundColor: '#ffffff', border: '1px solid #d1d5db', borderRadius: '0.375rem', padding: '0.25rem 0.5rem' }}>
            <Calendar size={14} color="#6b7280" />
            <select
              value={days}
              onChange={e => setDays(e.target.value)}
              style={{ border: 'none', background: 'none', fontSize: '0.8125rem', color: '#374151', outline: 'none' }}
            >
              <option value="7">Last 7 Days</option>
              <option value="30">Last 30 Days</option>
              <option value="90">Last 90 Days</option>
            </select>
          </div>

          <Button
            variant="outline"
            size="md"
            onClick={() => refetch()}
            disabled={isFetching}
            icon={<RefreshCw size={14} style={{ animation: isFetching ? 'dewey-spin 1s linear infinite' : 'none' }} />}
          >
            Refresh
          </Button>
        </div>
      </div>

      {isLoading ? (
        <LoadingSpinner size="lg" text="Calculating usage events and model costs..." />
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
          <span>{error instanceof Error ? error.message : 'Failed to load usage data'}</span>
          <Button variant="secondary" size="sm" onClick={() => refetch()} style={{ marginLeft: 'auto' }}>
            Retry
          </Button>
        </div>
      ) : (
        <>
          {/* Summary Metric Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '1rem',
              marginBottom: '1.5rem',
            }}
          >
            <div style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', border: '1px solid #e5e7eb', padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#6b7280', fontSize: '0.8125rem', marginBottom: '0.5rem' }}>
                <span>Estimated Cost</span>
                <DollarSign size={18} color="#059669" />
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#111827' }}>
                ${summary.estimatedCostUsd.toFixed(4)}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#6b7280', marginTop: '0.25rem' }}>
                Based on active model pricing
              </div>
            </div>

            <div style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', border: '1px solid #e5e7eb', padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#6b7280', fontSize: '0.8125rem', marginBottom: '0.5rem' }}>
                <span>Total Tokens</span>
                <Cpu size={18} color="#2563eb" />
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#111827' }}>
                {summary.totalTokens.toLocaleString()}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#6b7280', marginTop: '0.25rem' }}>
                {summary.promptTokens.toLocaleString()} prompt + {summary.completionTokens.toLocaleString()} comp
              </div>
            </div>

            <div style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', border: '1px solid #e5e7eb', padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#6b7280', fontSize: '0.8125rem', marginBottom: '0.5rem' }}>
                <span>Semantic Cache Hits</span>
                <Zap size={18} color="#d97706" />
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#111827' }}>
                {(summary.cacheHitRate * 100).toFixed(1)}%
              </div>
              <div style={{ fontSize: '0.75rem', color: '#6b7280', marginTop: '0.25rem' }}>
                Zero token latency queries
              </div>
            </div>

            <div style={{ backgroundColor: '#ffffff', borderRadius: '0.5rem', border: '1px solid #e5e7eb', padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#6b7280', fontSize: '0.8125rem', marginBottom: '0.5rem' }}>
                <span>Total Requests</span>
                <BarChart2 size={18} color="#7c3aed" />
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#111827' }}>
                {summary.totalRequests.toLocaleString()}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#6b7280', marginTop: '0.25rem' }}>
                Chat + Ingestion embedding calls
              </div>
            </div>
          </div>

          {/* Daily Usage Chart / Breakdown Table */}
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '0.5rem',
              border: '1px solid #e5e7eb',
              overflow: 'hidden',
              boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.05)',
            }}
          >
            <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid #e5e7eb', fontWeight: 600, color: '#111827' }}>
              Daily Consumption Breakdown
            </div>

            {daily.length === 0 ? (
              <EmptyState
                icon={<BarChart2 size={40} />}
                title="No usage recorded yet"
                description="Queries and document embeddings will appear here broken down by day and estimated cost."
              />
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f9fafb', borderBottom: '1px solid #e5e7eb', color: '#4b5563' }}>
                    <th style={{ padding: '0.75rem 1.25rem', fontWeight: 600 }}>Date</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Requests</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Prompt Tokens</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Completion Tokens</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Total Tokens</th>
                    <th style={{ padding: '0.75rem 1.25rem', fontWeight: 600, textAlign: 'right' }}>Est. Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {daily.map(day => (
                    <tr key={day.date} style={{ borderBottom: '1px solid #f3f4f6' }}>
                      <td style={{ padding: '0.75rem 1.25rem', fontWeight: 500, color: '#111827' }}>
                        {day.date}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', color: '#6b7280' }}>
                        {day.requestCount}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', color: '#6b7280' }}>
                        {day.promptTokens.toLocaleString()}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', color: '#6b7280' }}>
                        {day.completionTokens.toLocaleString()}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', fontWeight: 500, color: '#111827' }}>
                        {day.totalTokens.toLocaleString()}
                      </td>
                      <td style={{ padding: '0.75rem 1.25rem', textAlign: 'right', fontWeight: 600, color: '#059669' }}>
                        ${day.estimatedCostUsd.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
};
