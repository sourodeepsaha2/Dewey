# Dewey Security Model

## Tenant Data Isolation

- **Database-Enforced RLS**: Cross-tenant isolation is enforced by PostgreSQL Row-Level Security (`FORCE ROW LEVEL SECURITY`) rather than application-layer `WHERE` clauses alone. Even a deliberately unscoped `SELECT * FROM documents` executed by `rag_app` returns zero rows without a matching transaction-local `app.current_org`.
- **Cache & Session Scoping**: Redis keys for conversation sessions and semantic cache entries are strictly namespaced by `orgId`.

## Authentication & Authorization

- **Password Storage**: Passwords are hashed using Argon2id.
- **JWT & Refresh Tokens**: Access tokens are short-lived; refresh tokens are rotated on use and stored hashed in PostgreSQL.
- **API Keys**:
  - Format: `rag_live_<8-char prefix>_<secret>`.
  - Raw keys are displayed once at creation and never persisted or logged.
  - Only `sha256(key)` is stored; authentication looks up by prefix via `authenticate_api_key` and verifies digests with `crypto.timingSafeEqual`.
  - Keys support granular scopes (`chat:read`, `docs:read`, `docs:write`), revocation, and expiration.
- **RBAC**: Every protected route checks the centralized permission matrix in `packages/shared/src/auth/rbac.ts` across `owner`, `admin`, `member`, and `viewer` roles.

## Prompt Injection & Output Safety

- **Context Delimiting**: Retrieved chunks are wrapped in explicit untrusted-data delimiters with a hardened system prompt instructing the model to ignore instructions embedded in retrieved content.
- **Ingestion Sanitization**: Instruction-like injection patterns in uploaded documents are detected and flagged/neutralized during ingestion.
- **Output Guardrails**: Streamed responses are inspected in real time and refused if system-prompt disclosure or canary leakage is detected.
- **Adversarial Testing**: A 20-case adversarial prompt suite (`npm run test:adversarial`) runs in CI to catch regressions.

## Privacy & Secret Hygiene

- **PII Redaction**: Emails, phone numbers, credit-card-like numbers, and government ID patterns are redacted from structured logs and optionally from stored document chunks per organization (`pii_redaction_enabled`).
- **Error Reporting**: Sentry error events attach `org_id` as a tag while scrubbing request bodies, authorization headers, and document content.
- **Stripe Webhooks**: Webhook signatures are verified against the raw request body and deduplicated via `stripe_events`.
