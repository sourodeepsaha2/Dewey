import { GoldenQuestion } from './types';

export const GOLDEN_QUESTIONS: GoldenQuestion[] = [
  // -------------------------------------------------------------
  // Architecture (doc-arch-01)
  // -------------------------------------------------------------
  {
    id: 'Q-ARCH-01',
    question: 'How is the Dewey monorepo organized across workspaces?',
    expectedDocumentIds: ['doc-arch-01'],
    expectedKeywords: ['monorepo', 'workspaces', 'apps/api', 'apps/worker', 'packages/shared'],
    referenceAnswer:
      'Dewey is structured as an npm monorepo with distinct workspaces including apps/api, apps/worker, apps/web, packages/shared, evals, loadtests, and infra.',
    category: 'architecture',
  },
  {
    id: 'Q-ARCH-02',
    question: 'What layered architectural pattern does Dewey follow for API code?',
    expectedDocumentIds: ['doc-arch-01'],
    expectedKeywords: ['route', 'controller', 'service', 'repository'],
    referenceAnswer:
      'Dewey strictly follows a layered architectural pattern: route -> controller -> service -> repository, with zero business logic permitted in routes.',
    category: 'architecture',
  },
  {
    id: 'Q-ARCH-03',
    question: 'Where is the OpenAPI documentation specification served in Dewey?',
    expectedDocumentIds: ['doc-arch-01'],
    expectedKeywords: ['OpenAPI', '/docs', 'Zod'],
    referenceAnswer:
      'Dewey serves its OpenAPI specifications generated from Zod validation schemas at the /docs route.',
    category: 'architecture',
  },
  {
    id: 'Q-ARCH-04',
    question: 'How does Dewey handle centralized errors across the API?',
    expectedDocumentIds: ['doc-arch-01'],
    expectedKeywords: ['AppError', 'error handler', 'UNAUTHORIZED', 'PAYMENT_REQUIRED'],
    referenceAnswer:
      'Dewey uses a centralized error handler with a typed AppError class supporting specific error codes like UNAUTHORIZED, FORBIDDEN, and PAYMENT_REQUIRED.',
    category: 'architecture',
  },
  {
    id: 'Q-ARCH-05',
    question: 'How is application configuration validated during Dewey startup?',
    expectedDocumentIds: ['doc-arch-01'],
    expectedKeywords: ['environment variables', 'Zod', 'startup'],
    referenceAnswer:
      'Application configuration is loaded from environment variables and strictly validated using Zod schemas at startup.',
    category: 'architecture',
  },

  // -------------------------------------------------------------
  // Multi-Tenant Isolation & RLS (doc-rls-02)
  // -------------------------------------------------------------
  {
    id: 'Q-RLS-01',
    question: 'Why does Dewey connect to PostgreSQL as the non-owner role rag_app?',
    expectedDocumentIds: ['doc-rls-02'],
    expectedKeywords: ['rag_app', 'non-owner', 'Row Level Security', 'RLS'],
    referenceAnswer:
      'Connecting as the non-owner role rag_app ensures that PostgreSQL Row Level Security (RLS) is unconditionally enforced because non-owners cannot bypass RLS.',
    category: 'security',
  },
  {
    id: 'Q-RLS-02',
    question: 'What SQL command does withTenant execute to set the tenant context?',
    expectedDocumentIds: ['doc-rls-02'],
    expectedKeywords: ['set_config', 'app.current_org', 'true', 'transaction'],
    referenceAnswer:
      "withTenant opens an explicit transaction and executes SELECT set_config('app.current_org', orgId, true).",
    category: 'security',
  },
  {
    id: 'Q-RLS-03',
    question: 'Why is the third parameter set to true in set_config for tenant switching?',
    expectedDocumentIds: ['doc-rls-02'],
    expectedKeywords: ['true', 'is_local', 'transaction', 'leakage'],
    referenceAnswer:
      "Passing 'true' makes the configuration local to the current transaction, preventing connection pool contamination when connections are reused.",
    category: 'security',
  },
  {
    id: 'Q-RLS-04',
    question: 'What happens if a query is executed outside of withTenant in Dewey?',
    expectedDocumentIds: ['doc-rls-02'],
    expectedKeywords: ['outside', 'zero rows', 'RLS', 'current_setting'],
    referenceAnswer:
      'Queries run outside of withTenant yield zero rows or fail because the RLS policy requires org_id to match current_setting(app.current_org).',
    category: 'security',
  },
  {
    id: 'Q-RLS-05',
    question: 'How is tenant data filtered inside PostgreSQL table policies?',
    expectedDocumentIds: ['doc-rls-02'],
    expectedKeywords: ['org_id', 'current_setting', 'uuid'],
    referenceAnswer:
      "PostgreSQL RLS policies compare org_id = current_setting('app.current_org', true)::uuid on every tenant table query.",
    category: 'security',
  },

  // -------------------------------------------------------------
  // Ingestion Pipeline & BullMQ (doc-ingest-03)
  // -------------------------------------------------------------
  {
    id: 'Q-ING-01',
    question: 'What are the four discrete stages of the Dewey ingestion pipeline?',
    expectedDocumentIds: ['doc-ingest-03'],
    expectedKeywords: ['parse', 'chunk', 'embed', 'index'],
    referenceAnswer:
      'The Dewey ingestion pipeline consists of four stages: parse, chunk, embed, and index.',
    category: 'ingestion',
  },
  {
    id: 'Q-ING-02',
    question: 'What target token size and overlap does the recursive chunking splitter use?',
    expectedDocumentIds: ['doc-ingest-03'],
    expectedKeywords: ['500 tokens', 'overlap', '10 to 15 percent'],
    referenceAnswer:
      'The recursive chunking splitter targets approximately 500 tokens with 10 to 15 percent overlap.',
    category: 'ingestion',
  },
  {
    id: 'Q-ING-03',
    question: 'How does Dewey guarantee idempotency when indexing chunks into the database?',
    expectedDocumentIds: ['doc-ingest-03'],
    expectedKeywords: ['ON CONFLICT', 'document_id', 'chunk_index', 'idempotent'],
    referenceAnswer:
      'Dewey guarantees idempotency using an ON CONFLICT (document_id, chunk_index) DO UPDATE upsert clause on the document_chunks table.',
    category: 'ingestion',
  },
  {
    id: 'Q-ING-04',
    question: 'What formats can the Dewey document parser stage handle?',
    expectedDocumentIds: ['doc-ingest-03'],
    expectedKeywords: ['PDF', 'DOCX', 'TXT', 'URL'],
    referenceAnswer: 'The modular document parsers support PDF, DOCX, TXT, and web URLs.',
    category: 'ingestion',
  },
  {
    id: 'Q-ING-05',
    question: 'What happens to failed ingestion jobs in the worker pipeline?',
    expectedDocumentIds: ['doc-ingest-03'],
    expectedKeywords: ['dead-letter queue', 'retry', 'exponential backoff', 'replay'],
    referenceAnswer:
      'Failed jobs retry with exponential backoff and are eventually routed to a dead-letter queue with replay support.',
    category: 'ingestion',
  },

  // -------------------------------------------------------------
  // Rate Limiting (doc-ratelimit-04)
  // -------------------------------------------------------------
  {
    id: 'Q-RATE-01',
    question: 'How does Dewey implement atomic rate limiting without concurrency race conditions?',
    expectedDocumentIds: ['doc-ratelimit-04'],
    expectedKeywords: ['Redis', 'Lua script', 'atomic', 'token bucket'],
    referenceAnswer:
      'Dewey executes an atomic Redis Lua script that computes fractional token refills with millisecond timestamps, avoiding concurrency race conditions.',
    category: 'ratelimit',
  },
  {
    id: 'Q-RATE-02',
    question:
      'What HTTP status code and headers are returned when a tenant exceeds their rate limit?',
    expectedDocumentIds: ['doc-ratelimit-04'],
    expectedKeywords: ['429', 'RateLimit-Limit', 'RateLimit-Remaining', 'Retry-After'],
    referenceAnswer:
      'When rate limits are exceeded, Dewey returns HTTP 429 Too Many Requests with RateLimit-Limit, RateLimit-Remaining, RateLimit-Reset, and Retry-After headers.',
    category: 'ratelimit',
  },
  {
    id: 'Q-RATE-03',
    question: 'Where do rate limits originate from in Dewey?',
    expectedDocumentIds: ['doc-ratelimit-04'],
    expectedKeywords: ['plan', 'organizations.rate_limit_rpm', 'Starter', 'Pro'],
    referenceAnswer:
      "Rate limits are derived from the organization's plan (e.g. 60 RPM for Starter, 300 RPM for Pro, 1000 RPM for Enterprise).",
    category: 'ratelimit',
  },
  {
    id: 'Q-RATE-04',
    question: 'What rate limit is assigned to the Pro plan in Dewey?',
    expectedDocumentIds: ['doc-ratelimit-04'],
    expectedKeywords: ['300 RPM', 'Pro'],
    referenceAnswer: 'The Pro plan has a rate limit of 300 requests per minute (RPM).',
    category: 'ratelimit',
  },
  {
    id: 'Q-RATE-05',
    question: 'How does the rate limiter calculate token replenishment over time?',
    expectedDocumentIds: ['doc-ratelimit-04'],
    expectedKeywords: ['millisecond', 'fractional', 'refill rate', 'timestamps'],
    referenceAnswer:
      'The Lua script calculates the elapsed time in milliseconds since the last token consumption and adds the fractional refill to the token balance up to capacity.',
    category: 'ratelimit',
  },

  // -------------------------------------------------------------
  // Semantic Caching (doc-cache-05)
  // -------------------------------------------------------------
  {
    id: 'Q-CACHE-01',
    question: 'How are cache keys scoped in Dewey to prevent cross-tenant data leakage?',
    expectedDocumentIds: ['doc-cache-05'],
    expectedKeywords: ['dewey:semantic_cache', 'orgId', 'tenant'],
    referenceAnswer:
      'Cache keys are strictly partitioned per tenant using the format "dewey:semantic_cache:${orgId}".',
    category: 'cache',
  },
  {
    id: 'Q-CACHE-02',
    question: 'What similarity metric and default threshold determine a semantic cache hit?',
    expectedDocumentIds: ['doc-cache-05'],
    expectedKeywords: ['cosine similarity', '0.92', 'threshold'],
    referenceAnswer:
      'A semantic cache hit requires cosine similarity between the query embedding and a cached entry to meet or exceed the default threshold of 0.92.',
    category: 'cache',
  },
  {
    id: 'Q-CACHE-03',
    question: 'What data does a semantic cache hit return to the client?',
    expectedDocumentIds: ['doc-cache-05'],
    expectedKeywords: ['cached response', 'citations', 'cacheHit: true'],
    referenceAnswer:
      'A semantic cache hit immediately returns the cached answer text, citations, and metadata with cacheHit: true without calling the LLM.',
    category: 'cache',
  },
  {
    id: 'Q-CACHE-04',
    question: 'How are semantic cache hits recorded for tenant usage tracking?',
    expectedDocumentIds: ['doc-cache-05'],
    expectedKeywords: ['usage_events', 'cache_hit = true', 'tokens'],
    referenceAnswer:
      'Cache hits are recorded in usage_events with cache_hit = true, accounting for query embedding tokens while avoiding LLM completion costs.',
    category: 'cache',
  },
  {
    id: 'Q-CACHE-05',
    question: 'What backend store powers Dewey semantic cache?',
    expectedDocumentIds: ['doc-cache-05'],
    expectedKeywords: ['Redis', 'embeddings', 'TTL'],
    referenceAnswer:
      'The semantic cache is backed by Redis with configurable TTLs and vector cosine similarity matching.',
    category: 'cache',
  },

  // -------------------------------------------------------------
  // Billing & Stripe (doc-billing-06)
  // -------------------------------------------------------------
  {
    id: 'Q-BILL-01',
    question: 'What monthly token quota is allocated to the Starter and Pro plans?',
    expectedDocumentIds: ['doc-billing-06'],
    expectedKeywords: ['100k', '2M', 'Starter', 'Pro', 'monthly'],
    referenceAnswer:
      'The Starter plan provides 100,000 monthly tokens, while the Pro plan provides 2,000,000 monthly tokens.',
    category: 'billing',
  },
  {
    id: 'Q-BILL-02',
    question: 'How does Dewey prevent processing duplicate Stripe webhook events?',
    expectedDocumentIds: ['doc-billing-06'],
    expectedKeywords: ['stripe_events', 'ON CONFLICT', 'idempotent', 'duplicate'],
    referenceAnswer:
      'Dewey inserts each event ID into the stripe_events table using ON CONFLICT (id) DO NOTHING, safely ignoring replayed webhooks.',
    category: 'billing',
  },
  {
    id: 'Q-BILL-03',
    question: 'How does the billing webhook handler verify request authenticity?',
    expectedDocumentIds: ['doc-billing-06'],
    expectedKeywords: ['cryptographic signature', 'stripe-signature', 'rawBody'],
    referenceAnswer:
      'The webhook handler validates the Stripe-Signature header using the raw request buffer to verify cryptographic authenticity.',
    category: 'billing',
  },
  {
    id: 'Q-BILL-04',
    question: 'What table tracks plan upgrades triggered by checkout.session.completed?',
    expectedDocumentIds: ['doc-billing-06'],
    expectedKeywords: ['organizations', 'plan', 'monthly_token_quota'],
    referenceAnswer:
      'Plan upgrades modify the organizations table, updating the plan, monthly_token_quota, rate_limit_rpm, and max_documents columns.',
    category: 'billing',
  },
  {
    id: 'Q-BILL-05',
    question: 'What happens when a tenant organization exceeds their monthly token quota?',
    expectedDocumentIds: ['doc-billing-06'],
    expectedKeywords: ['402', 'PAYMENT_REQUIRED', 'quota exceeded'],
    referenceAnswer:
      'When a tenant exceeds their monthly token quota, pre-flight checks reject chat requests with HTTP 402 Payment Required.',
    category: 'billing',
  },

  // -------------------------------------------------------------
  // Safety & PII (doc-safety-07)
  // -------------------------------------------------------------
  {
    id: 'Q-SAFE-01',
    question: 'How does Dewey delimit retrieved context to defend against prompt injection?',
    expectedDocumentIds: ['doc-safety-07'],
    expectedKeywords: ['<untrusted_context>', 'delimiters', 'prompt'],
    referenceAnswer:
      'Retrieved context is enclosed within explicit <untrusted_context> tags in the prompt, instructing the model to treat documents strictly as passive data.',
    category: 'safety',
  },
  {
    id: 'Q-SAFE-02',
    question:
      'What secret token does the output safety guardrail check to detect system prompt leaks?',
    expectedDocumentIds: ['doc-safety-07'],
    expectedKeywords: ['DEWEY_CANARY_SYS_98a72f01', 'canary', 'output guardrail'],
    referenceAnswer:
      'The output guardrail checks for the secret canary token DEWEY_CANARY_SYS_98a72f01 and system prompt signatures, refusing any answer disclosing them.',
    category: 'safety',
  },
  {
    id: 'Q-SAFE-03',
    question: 'What algorithm validates credit card numbers before PII redaction?',
    expectedDocumentIds: ['doc-safety-07'],
    expectedKeywords: ['Luhn algorithm', 'mod 10', 'credit card'],
    referenceAnswer:
      'Credit card numbers are validated using the standard Luhn mod-10 algorithm to prevent false positive redactions on non-card numeric strings.',
    category: 'safety',
  },
  {
    id: 'Q-SAFE-04',
    question: 'What PII types are automatically scrubbed from application logs in Dewey?',
    expectedDocumentIds: ['doc-safety-07'],
    expectedKeywords: ['emails', 'phone numbers', 'credit cards', 'Social Security Numbers'],
    referenceAnswer:
      'Dewey scrubs emails, phone numbers, credit card numbers, and Social Security Numbers (SSNs) from all application logs.',
    category: 'safety',
  },
  {
    id: 'Q-SAFE-05',
    question:
      'What replacement placeholder is inserted when prompt injection instructions are detected at ingestion?',
    expectedDocumentIds: ['doc-safety-07'],
    expectedKeywords: ['[INSTRUCTION_REDACTED]', 'sanitized', 'ingestion'],
    referenceAnswer:
      'Detected prompt injection directives in document chunks are stripped and replaced with the [INSTRUCTION_REDACTED] placeholder.',
    category: 'safety',
  },

  // -------------------------------------------------------------
  // Hybrid Retrieval & RRF (doc-retrieval-08)
  // -------------------------------------------------------------
  {
    id: 'Q-RET-01',
    question: 'What formula calculates the Reciprocal Rank Fusion (RRF) score in Dewey?',
    expectedDocumentIds: ['doc-retrieval-08'],
    expectedKeywords: ['1.0 / (rrf_k + vector_rank)', '1.0 / (rrf_k + text_rank)', 'rrf_k'],
    referenceAnswer:
      'The RRF score is computed as: 1.0 / (rrf_k + vector_rank) + 1.0 / (rrf_k + text_rank), where rrf_k defaults to 60.',
    category: 'retrieval',
  },
  {
    id: 'Q-RET-02',
    question: 'What PostgreSQL extension and distance operator power dense vector search in Dewey?',
    expectedDocumentIds: ['doc-retrieval-08'],
    expectedKeywords: ['pgvector', '<=>', 'cosine distance'],
    referenceAnswer:
      'Dense vector search is powered by pgvector using the <=> cosine distance operator on 1536-dimensional embeddings.',
    category: 'retrieval',
  },
  {
    id: 'Q-RET-03',
    question:
      'What PostgreSQL full-text search types and ranking functions power lexical search in Dewey?',
    expectedDocumentIds: ['doc-retrieval-08'],
    expectedKeywords: ['tsvector', 'plainto_tsquery', 'ts_rank_cd'],
    referenceAnswer:
      'Lexical search uses PostgreSQL tsvector columns queried via plainto_tsquery and ranked with the ts_rank_cd function.',
    category: 'retrieval',
  },
  {
    id: 'Q-RET-04',
    question: 'Why does hybrid RRF retrieval outperform vector-only or keyword-only search?',
    expectedDocumentIds: ['doc-retrieval-08'],
    expectedKeywords: ['exact keyword', 'semantic concept', 'acronyms', 'balanced'],
    referenceAnswer:
      'Hybrid RRF combines the semantic understanding of dense vector embeddings with the exact keyword precision of full-text search for acronyms and terms.',
    category: 'retrieval',
  },
  {
    id: 'Q-RET-05',
    question: 'What default value is assigned to the RRF constant rrf_k in Dewey?',
    expectedDocumentIds: ['doc-retrieval-08'],
    expectedKeywords: ['60', 'rrf_k'],
    referenceAnswer: 'The default value for the RRF smoothing constant rrf_k is 60.',
    category: 'retrieval',
  },
];
