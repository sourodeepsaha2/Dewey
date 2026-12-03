# Dewey Architecture

## System Overview

Dewey separates online query serving (`apps/api`), offline document ingestion (`apps/worker`), and client presentation (`apps/web`), sharing domain logic and infrastructure primitives through `packages/shared`.

```
                  ┌───────────────┐        ┌───────────────────┐
                  │   apps/web    │        │ Embeddable Widget │
                  │ (React/Vite)  │        │   (widget.js)     │
                  └───────┬───────┘        └─────────┬─────────┘
                          │ HTTPS / SSE              │ HTTPS / SSE
                          ▼                          ▼
                  ┌────────────────────────────────────────────┐
                  │            apps/api (Express /v1)          │
                  │  Auth (JWT/API Key) · RBAC · Rate Limiter  │
                  │  Hybrid RRF Retrieval · SSE Chat · Billing │
                  └──────┬─────────────┬──────────────┬────────┘
                         │             │              │
             withTenant  │    Redis    │  BullMQ      │ S3 / MinIO
             (RLS)       ▼             ▼              ▼
                 ┌─────────────┐ ┌──────────┐  ┌─────────────┐
                 │ PostgreSQL  │ │  Redis 7 │  │   Object    │
                 │  pgvector   │ │  Cache / │  │   Storage   │
                 │  + tsvector │ │ Sessions │  └──────▲──────┘
                 └──────▲──────┘ └────▲─────┘         │
                        │             │               │
                        │      ┌──────┴───────────────┴──────┐
                        └──────┤   apps/worker (BullMQ)      │
                               │ parse → chunk → embed → idx │
                               └─────────────────────────────┘
```

## Multi-Tenant Isolation

- Every tenant-owned table (`documents`, `document_chunks`, `ingestion_jobs`, `api_keys`, `usage_events`, `memberships`) has `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`.
- Runtime database connections use the non-owner `rag_app` role (never `postgres`), ensuring PostgreSQL enforces RLS policies on every query.
- All tenant queries execute inside `withTenant(orgId, async (client) => ...)`, which opens a transaction and runs `SELECT set_config('app.current_org', $1, true)` so the setting is transaction-scoped and automatically cleared when the transaction ends.

## Asynchronous Ingestion Pipeline

1. **Upload / Deduplicate**: `POST /v1/documents` checks the organization's `max_documents` plan limit, computes `sha256(content)`, returns an existing record on `(org_id, content_hash)` match, or stores raw bytes in S3/MinIO and enqueues a BullMQ job.
2. **Parse**: Format-specific parsers (`PDF`, `DOCX`, `TXT`, `URL`) extract text while preserving page numbers for citations.
3. **Sanitize & Chunk**: Ingestion-time prompt-injection pattern detection and optional tenant PII redaction run before splitting text via a pluggable `ChunkingStrategy`.
4. **Embed & Index**: Embeddings are generated in batches with exponential backoff and written using idempotent upserts on `UNIQUE (document_id, chunk_index)`.
5. **Resilience**: Transient errors retry with exponential backoff; exhausted jobs move to the dead-letter queue (`document-ingestion-dlq`) and can be replayed via API or CLI.

## Hybrid Retrieval & Resilient Generation

- **Hybrid Search**: `hybrid_search(...)` fuses `pgvector` cosine distance ranks and PostgreSQL `tsvector` full-text ranks via Reciprocal Rank Fusion (`1 / (rrf_k + rank)`), supporting JSONB metadata filters.
- **Reranking**: Optional pluggable `Reranker` (`NoopReranker`, `CrossEncoderReranker`, `LLMReranker`).
- **LLM Resilience**: `ResilientLLMProvider` wraps primary and fallback providers (Claude / OpenAI) with retries, exponential backoff, and a three-state `CircuitBreaker` (`CLOSED` → `OPEN` → `HALF_OPEN`).
- **Streaming & Cancellation**: `POST /v1/chat` streams tokens over SSE (`text/event-stream`), emits structured citations, and wires `res.on('close')` to an `AbortController` to cancel upstream LLM calls on client disconnect.

## Observability & Graceful Shutdown

- **Tracing**: OpenTelemetry spans trace HTTP requests, retrieval, reranking, embeddings, and LLM calls.
- **Metrics**: Prometheus counters and histograms track HTTP latency, queue depth, job duration, LLM latency/errors, token usage, cache hits, and rate-limit rejections.
- **Shutdown**: `ShutdownManager` marks `/ready` as `503` immediately on `SIGTERM`/`SIGINT`, stops accepting new connections, drains active in-flight requests, and cleanly closes BullMQ workers/queues, Redis, and PostgreSQL pools.
