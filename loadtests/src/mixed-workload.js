import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.TARGET_URL || 'http://localhost:3000';
const API_KEY = __ENV.API_KEY || 'rag_live_testkey1_dummysecretkeyvalue1234567890';

export const options = {
  scenarios: {
    chat_traffic: {
      executor: 'ramping-vus',
      startVUs: 10,
      stages: [
        { duration: '5s', target: 50 },
        { duration: '15s', target: 200 },
        { duration: '15s', target: 200 },
        { duration: '5s', target: 0 },
      ],
      exec: 'chatTask',
    },
    document_ingestion: {
      executor: 'ramping-vus',
      startVUs: 2,
      stages: [
        { duration: '5s', target: 10 },
        { duration: '15s', target: 30 },
        { duration: '15s', target: 30 },
        { duration: '5s', target: 0 },
      ],
      exec: 'ingestTask',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<2500'],
    http_req_failed: ['rate<0.02'],
  },
};

const SAMPLE_DOCS = [
  {
    title: 'PostgreSQL Row Level Security Guide',
    content: 'Row-Level Security (RLS) restricts which rows are returned by queries or can be inserted, updated, or deleted by commands. In Dewey, every tenant has their data partitioned by org_id and queries run within withTenant(orgId, fn).',
  },
  {
    title: 'Reciprocal Rank Fusion Hybrid Architecture',
    content: 'Hybrid search combines lexical retrieval (BM25 with tsvector) and dense vector embeddings (pgvector). The Reciprocal Rank Fusion algorithm assigns a score 1 / (k + rank) to harmonize scores without score calibration.',
  },
  {
    title: 'Redis Token Bucket Rate Limiting',
    content: 'Dewey utilizes atomic Redis Lua scripts to execute token-bucket rate limiting in a single round-trip, supporting distinct bursts and replenishment rates per organization plan tier.',
  },
];

export default function () {
  if (Math.random() < 0.8) {
    chatTask();
  } else {
    ingestTask();
  }
}

export function chatTask() {
  const url = `${BASE_URL}/v1/chat`;
  const payload = JSON.stringify({
    message: 'Can you summarize how Dewey protects multi-tenant boundaries?',
    topK: 3,
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${API_KEY}`,
      'User-Agent': 'k6-mixed-workload-chat/1.0',
    },
    timeout: '10s',
  };

  const res = http.post(url, payload, params);

  check(res, {
    'chat status is 200': r => r.status === 200,
    'chat response received': r => r.body && r.body.length > 0,
  });

  sleep(0.2 + Math.random() * 0.3);
}

export function ingestTask() {
  const url = `${BASE_URL}/v1/documents`;
  const doc = SAMPLE_DOCS[Math.floor(Math.random() * SAMPLE_DOCS.length)];

  // Boundary for multipart/form-data
  const boundary = '--------------------------deweyk6boundary123456';
  const body =
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="title"\r\n\r\n` +
    `${doc.title}\r\n` +
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="file"; filename="sample.txt"\r\n` +
    `Content-Type: text/plain\r\n\r\n` +
    `${doc.content}\r\n` +
    `--${boundary}--\r\n`;

  const params = {
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      Authorization: `Bearer ${API_KEY}`,
      'User-Agent': 'k6-mixed-workload-ingest/1.0',
    },
    timeout: '15s',
  };

  const res = http.post(url, body, params);

  check(res, {
    'ingest status is 201 or 202 or 200': r => [200, 201, 202].includes(r.status),
  });

  sleep(0.5 + Math.random() * 0.5);
}

export function handleSummary(data) {
  const p95 = data.metrics.http_req_duration ? data.metrics.http_req_duration.values['p(95)'] : 0;
  const p90 = data.metrics.http_req_duration ? data.metrics.http_req_duration.values['p(90)'] : 0;
  const avg = data.metrics.http_req_duration ? data.metrics.http_req_duration.values.avg : 0;
  const errorRate = data.metrics.http_req_failed ? data.metrics.http_req_failed.values.rate : 0;
  const reqs = data.metrics.http_reqs ? data.metrics.http_reqs.values.count : 0;

  const summaryText = `
================================================================================
               DEWEY K6 MIXED WORKLOAD SUMMARY (Chat + Ingest)
================================================================================
  Total Requests:       ${reqs}
  Avg Duration:         ${avg.toFixed(1)} ms
  p90 Duration:         ${p90.toFixed(1)} ms
  p95 Duration:         ${p95.toFixed(1)} ms
  Error Rate:           ${(errorRate * 100).toFixed(2)} %
  Thresholds Passed:    ${p95 < 2500 && errorRate < 0.02 ? 'YES' : 'NO'}
================================================================================
`;

  return {
    stdout: summaryText,
    'loadtests/reports/summary-mixed-workload.json': JSON.stringify(data, null, 2),
  };
}
