# Dewey

**Dewey** is a production-grade, multi-tenant Retrieval-Augmented Generation (RAG) API platform, asynchronous document ingestion pipeline, RAG evaluation harness, and embeddable chat widget.

## Architecture

Dewey is organized as an npm workspaces monorepo:

| Package | Purpose |
| :--- | :--- |
| `apps/api` | Express REST & SSE API (`/v1`), JWT + API key auth, RBAC, hybrid retrieval, streaming chat, billing, OpenAPI `/docs`, Prometheus `/metrics` |
| `apps/worker` | BullMQ asynchronous ingestion worker (`parse` → `chunk` → `embed` → `index`) with retries and dead-letter queue |
| `apps/web` | Vite + React 18 + TypeScript dashboard and single-script embeddable chat widget (`/widget.js`) |
| `packages/shared` | Shared TypeScript library: Zod config, PostgreSQL RLS `withTenant`, auth/RBAC, parsers, chunkers, LLM circuit breaker, rate limiter, semantic cache, safety, OpenTelemetry, Sentry, graceful shutdown |
| `evals` | Golden dataset (40 questions, 8 corpus docs), retrieval metrics (`Recall@k`, `MRR`, `Hit Rate`), LLM judge, CI regression gate, and 20-case adversarial security suite |
| `loadtests` | k6 load-testing scripts (500 VU chat ramp & mixed ingest/chat workload) |
| `infra` | Prometheus scrape/alerting configs and Grafana dashboard provisioning |

## Core Capabilities

- **Strict Multi-Tenancy**: PostgreSQL Row-Level Security (`FORCE ROW LEVEL SECURITY`) enforced via a non-owner `rag_app` role and transactional `withTenant(orgId, fn)` helper.
- **Authentication & RBAC**: Argon2id password hashing, short-lived JWT access tokens, rotating refresh tokens, scoped API keys (`rag_live_<prefix>_<secret>`, SHA-256 hashed, timing-safe comparison), and 4-tier RBAC (`owner`, `admin`, `member`, `viewer`).
- **Async Ingestion Pipeline**: S3/MinIO object storage, SHA-256 deduplication, PDF/DOCX/TXT/URL parsers, pluggable `ChunkingStrategy`, batched embeddings with exponential backoff, idempotent chunk upserts, and DLQ replay.
- **Hybrid Retrieval & Streaming Chat**: `pgvector` + `tsvector` Reciprocal Rank Fusion (RRF), pluggable rerankers, resilient Claude/OpenAI LLM providers with circuit breaker and fallback, Redis conversation sessions, and SSE streaming with inline citations and disconnect cancellation.
- **Protection & Billing**: Atomic Redis Lua token-bucket rate limiter, monthly token quotas, tenant-scoped semantic cache, usage cost analytics, and idempotent Stripe checkout/webhooks.
- **Input & Output Safety**: Hardened context delimiting, ingestion-time prompt-injection sanitization, real-time system-prompt leak detection, and tenant-configurable PII redaction.
- **Observability & Resilience**: OpenTelemetry tracing, Prometheus metrics, Grafana dashboards, tenant-tagged Sentry error reporting (PII/content scrubbed), and zero-drop graceful shutdown.

## Quickstart

### 1. Environment Setup

```bash
cp .env.example .env
npm install
```

### 2. Start Infrastructure (Postgres with pgvector & Redis)

```bash
docker compose up -d postgres redis
```

### 3. Run Database Migrations

```bash
npm run migrate
```

### 4. Start Services (Development)

```bash
# Terminal 1: API Server (http://localhost:3000)
npm run dev

# Terminal 2: BullMQ Ingestion Worker
npm run dev:worker

# Terminal 3: React Dashboard & Widget (http://localhost:5173)
npm run dev --workspace=@dewey/web
```

Or boot the full Docker Compose stack (including Prometheus & Grafana):

```bash
docker compose up --build
```

## Service Endpoints

| Service | URL |
| :--- | :--- |
| Frontend Dashboard | `http://localhost:5173` |
| Widget Test Page | `http://localhost:5173/widget-test.html` |
| API Liveness / Readiness | `http://localhost:3000/health` / `http://localhost:3000/ready` |
| OpenAPI Swagger Docs | `http://localhost:3000/docs` |
| Prometheus Metrics | `http://localhost:3000/metrics` |
| Grafana Dashboard | `http://localhost:3001` (`admin` / `admin`) |

## Embeddable Chat Widget

Embed Dewey on any HTML page with a single script tag using a scope-limited, origin-restricted API key:

```html
<script
  src="https://your-dewey-host/widget.js"
  data-api-key="rag_live_prefix12_your_scoped_key"
  data-api-url="https://api.your-dewey-host"
  data-title="Dewey Assistant"
  data-allowed-origins="https://your-site.com"
></script>
```

## Testing, Evals & Load Testing

```bash
# Lint & TypeScript strict checks across all workspaces
npm run lint
npm run typecheck

# Full unit & integration test suite (Testcontainers)
npm test

# 20-case adversarial prompt injection suite
npm run test:adversarial

# RAG quality evaluation CLI (Vector vs BM25 vs Hybrid RRF)
npm run eval

# k6 load tests
npm run loadtest:chat
npm run loadtest:mixed
```
