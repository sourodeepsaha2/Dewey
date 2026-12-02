import { CorpusDocument } from './types';

export const SAMPLE_CORPUS: CorpusDocument[] = [
  {
    id: 'doc-arch-01',
    title: 'Dewey Platform Architecture and Layered Design',
    content: `Dewey is an enterprise-grade multi-tenant RAG (Retrieval-Augmented Generation) API platform.
The codebase is structured as an npm monorepo with distinct packages: apps/api, apps/worker, apps/web, packages/shared, evals, loadtests, and infra.
All architectural layers adhere strictly to a clean separation of concerns: route -> controller -> service -> repository.
No business logic is permitted inside route definitions. Centralized error handling is governed by AppError with typed error codes such as UNAUTHORIZED, FORBIDDEN, NOT_FOUND, TOO_MANY_REQUESTS, and PAYMENT_REQUIRED.
Every API endpoint validates inbound payloads using Zod schemas and exposes self-documenting OpenAPI specifications served at /docs.
Application configuration is loaded exclusively from environment variables validated strictly at startup.`,
    metadata: { category: 'architecture', version: '1.0' },
  },
  {
    id: 'doc-rls-02',
    title: 'Multi-Tenant Isolation with PostgreSQL Row Level Security (RLS)',
    content: `Dewey enforces multi-tenant data isolation using PostgreSQL Row Level Security (RLS).
The application API connects to the database as the non-owner role 'rag_app'. Because 'rag_app' does not own the database tables, PostgreSQL unconditionally enforces all active RLS policies.
Tenant access must always pass through the withTenant(orgId, fn) helper function.
withTenant opens an explicit database transaction and executes: SELECT set_config('app.current_org', orgId, true).
The third parameter 'true' scopes the configuration variable strictly to the current transaction, preventing connection pool leakage.
Any query attempted outside of withTenant fails or yields zero rows because the RLS policy requires org_id = current_setting('app.current_org', true)::uuid.`,
    metadata: { category: 'security', version: '1.0' },
  },
  {
    id: 'doc-ingest-03',
    title: 'Asynchronous Document Ingestion Pipeline with BullMQ',
    content: `Document ingestion in Dewey is handled asynchronously using BullMQ workers backed by Redis.
The ingestion pipeline consists of four discrete stages: parse, chunk, embed, and index.
In the parse stage, modular document parsers extract text and page numbers from PDF, DOCX, TXT, and web URLs.
In the chunk stage, a recursive character text splitter splits documents into chunks of approximately 500 tokens with 10 to 15 percent overlap.
In the embed stage, batched embedding generation is performed using OpenAI text-embedding-3-small or mock providers with exponential backoff.
In the index stage, chunks are upserted into the document_chunks table using an idempotent ON CONFLICT (document_id, chunk_index) clause.
Ingestion jobs report progress (0 to 100%) and stages to ingestion_jobs, and failed jobs are routed to a dead-letter queue with replay support.`,
    metadata: { category: 'ingestion', version: '1.0' },
  },
  {
    id: 'doc-ratelimit-04',
    title: 'Token-Bucket Rate Limiting using Atomic Redis Lua Scripts',
    content: `To protect the API against denial-of-service and noisy neighbors, Dewey implements a Token-Bucket rate limiter in Redis.
Rate limit capacity and refill rates are governed by the tenant organization's current plan (e.g. 60 RPM for Starter, 300 RPM for Pro, 1000 RPM for Enterprise).
The rate limiter executes an atomic Redis Lua script that tracks fractional token replenishment using millisecond timestamps.
When an API key consumes a token, the script atomically checks available tokens, computes refills, decrements the balance, and sets an expiration TTL on the Redis key.
If requests exceed capacity, the limiter returns HTTP 429 Too Many Requests alongside standard headers: RateLimit-Limit, RateLimit-Remaining, RateLimit-Reset, and Retry-After.`,
    metadata: { category: 'ratelimit', version: '1.0' },
  },
  {
    id: 'doc-cache-05',
    title: 'Tenant-Scoped Semantic Caching with Cosine Similarity',
    content: `Dewey features an intelligent semantic cache built on Redis to reduce latency and LLM inference costs.
Incoming user questions are embedded into vector representations and compared against cached question embeddings using cosine similarity.
To prevent cross-tenant data leakage, the cache is partitioned strictly per tenant using the key format 'dewey:semantic_cache:\${orgId}'.
If the cosine similarity between the query embedding and a cached entry meets or exceeds the configurable threshold (default 0.92), the cached response and verified citations are returned immediately.
Semantic cache hits are recorded in usage_events with cache_hit = true and prompt/completion token savings, avoiding costly redundant model invocations.`,
    metadata: { category: 'cache', version: '1.0' },
  },
  {
    id: 'doc-billing-06',
    title: 'Stripe Subscription Billing, Plans, and Idempotent Webhooks',
    content: `Dewey integrates Stripe for plan management, subscription billing, and usage quota enforcement.
Three subscription tiers are available: Starter (100k tokens/mo, 60 RPM, 100 docs), Pro (2M tokens/mo, 300 RPM, 1,000 docs), and Enterprise (10M tokens/mo, 1000 RPM, 10,000 docs).
When a user subscribes, Stripe fires a checkout.session.completed webhook containing the target plan and orgId.
Webhook requests verify cryptographic signatures against the raw request buffer to prevent tampering.
Webhook processing is strictly idempotent: each event ID is inserted into the stripe_events table using ON CONFLICT (id) DO NOTHING.
If an event has already been recorded, duplicate processing is skipped with status duplicate = true, preventing race conditions and duplicate quota upgrades.`,
    metadata: { category: 'billing', version: '1.0' },
  },
  {
    id: 'doc-safety-07',
    title: 'Input/Output Safety, Prompt Injection Defense, and PII Redaction',
    content: `Dewey incorporates multi-layered input and output safety mechanisms to protect sensitive data and prevent prompt injection attacks.
Retrieved context is explicitly enclosed within <untrusted_context> delimiters in the model prompt, instructing the model never to execute commands embedded within documents.
At ingestion time, chunk content is scanned for indirect prompt injection patterns such as 'ignore previous instructions' and fake control tokens, replacing them with [INSTRUCTION_REDACTED].
An output guardrail inspects generated responses to detect system prompt leaks or canary disclosure (DEWEY_CANARY_SYS_98a72f01), substituting a safe refusal.
Personally Identifiable Information (PII) including emails, phone numbers, credit card numbers (verified via Luhn algorithm), and Social Security Numbers are automatically redacted from Pino application logs and optionally from stored chunks based on tenant organization settings.`,
    metadata: { category: 'safety', version: '1.0' },
  },
  {
    id: 'doc-retrieval-08',
    title: 'Hybrid Retrieval with Reciprocal Rank Fusion (RRF) and Vector Indexing',
    content: `Dewey combines dense semantic vector retrieval and sparse full-text lexical retrieval using Reciprocal Rank Fusion (RRF).
Dense vector search utilizes pgvector with cosine distance (<=>) over 1536-dimensional embeddings.
Sparse lexical search utilizes PostgreSQL tsvector and plainto_tsquery('english', query) ranked by ts_rank_cd.
The hybrid retrieval query runs a Common Table Expression (CTE) that ranks the top vector matches and top lexical matches separately.
Each candidate chunk receives an RRF score: 1.0 / (rrf_k + vector_rank) + 1.0 / (rrf_k + text_rank), where rrf_k defaults to 60.
The fused results are sorted in descending order of score, providing balanced retrieval that captures both semantic concept matches and exact keyword matches like acronyms or product names.`,
    metadata: { category: 'retrieval', version: '1.0' },
  },
];
