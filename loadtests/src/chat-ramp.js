import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.TARGET_URL || 'http://localhost:3000';
const API_KEY = __ENV.API_KEY || 'rag_live_testkey1_dummysecretkeyvalue1234567890';

export const options = {
  stages: [
    { duration: '5s', target: 50 },    // Warm-up to 50 VUs
    { duration: '10s', target: 200 },   // Ramp up to 200 VUs
    { duration: '15s', target: 500 },   // Spike to 500 concurrent VUs
    { duration: '10s', target: 500 },   // Sustain 500 VUs peak load
    { duration: '5s', target: 0 },      // Ramp down to 0
  ],
  thresholds: {
    http_req_duration: ['p(95)<2000'], // 95% of requests must complete under 2000ms
    http_req_failed: ['rate<0.01'],    // Error rate must remain under 1%
  },
};

const SAMPLE_QUERIES = [
  'How does Dewey enforce tenant isolation with PostgreSQL RLS?',
  'Explain the Reciprocal Rank Fusion hybrid retrieval algorithm.',
  'What is the token-bucket algorithm implementation using Redis Lua?',
  'How does the BullMQ worker handle idempotency and dead-letter queues?',
  'Explain the semantic caching threshold and similarity calculation.',
  'How does Dewey protect against prompt injection inside documents?',
  'What are the rate limit limits for free versus enterprise plans?',
  'How does Dewey handle PII redaction for organization data?',
];

export default function () {
  const query = SAMPLE_QUERIES[Math.floor(Math.random() * SAMPLE_QUERIES.length)];
  const url = `${BASE_URL}/v1/chat`;

  const payload = JSON.stringify({
    message: query,
    topK: 5,
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${API_KEY}`,
      'User-Agent': 'k6-chat-ramp-test/1.0',
    },
    timeout: '10s',
  };

  const res = http.post(url, payload, params);

  check(res, {
    'status is 200': r => r.status === 200,
    'response body received': r => r.body && r.body.length > 0,
  });

  sleep(0.1 + Math.random() * 0.2);
}

export function handleSummary(data) {
  const p95 = data.metrics.http_req_duration ? data.metrics.http_req_duration.values['p(95)'] : 0;
  const p90 = data.metrics.http_req_duration ? data.metrics.http_req_duration.values['p(90)'] : 0;
  const avg = data.metrics.http_req_duration ? data.metrics.http_req_duration.values.avg : 0;
  const errorRate = data.metrics.http_req_failed ? data.metrics.http_req_failed.values.rate : 0;
  const reqs = data.metrics.http_reqs ? data.metrics.http_reqs.values.count : 0;
  const rps = data.metrics.http_reqs ? data.metrics.http_reqs.values.rate : 0;

  const summaryText = `
================================================================================
                    DEWEY K6 CHAT LOAD TEST SUMMARY (500 VUs)
================================================================================
  Total Requests:       ${reqs}
  Throughput:           ${rps.toFixed(1)} req/s
  Avg Latency:          ${avg.toFixed(1)} ms
  p90 Latency:          ${p90.toFixed(1)} ms
  p95 Latency:          ${p95.toFixed(1)} ms
  Error Rate:           ${(errorRate * 100).toFixed(2)} %
  Thresholds Passed:    ${p95 < 2000 && errorRate < 0.01 ? 'YES' : 'NO'}
================================================================================
`;

  return {
    stdout: summaryText,
    'loadtests/reports/summary-chat-ramp.json': JSON.stringify(data, null, 2),
  };
}
