# Contributing to Dewey

Thank you for contributing to Dewey!

## Prerequisites

- Node.js 20+
- npm 10+
- Docker Desktop (for PostgreSQL `pgvector`, Redis, and Testcontainers integration tests)

## Local Setup

```bash
cp .env.example .env
npm install
docker compose up -d postgres redis
npm run migrate
```

## Development Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Express API with hot reload (`:3000`) |
| `npm run dev:worker` | Start BullMQ document ingestion worker |
| `npm run dev:web` | Start Vite React dashboard & widget (`:5173`) |
| `npm run lint` | Run ESLint across all TypeScript workspaces |
| `npm run typecheck` | Run strict TypeScript typechecking across all workspaces |
| `npm run build` | Build all packages and frontend production bundle |
| `npm test` | Run all unit and Testcontainers integration tests |
| `npm run test:adversarial` | Run the 20-case prompt-injection adversarial suite |
| `npm run eval` | Run the RAG retrieval & answer quality evaluation CLI |
| `npm run verify` | Run `lint`, `typecheck`, `build`, and `test` end-to-end |

## Coding Standards

- **Strict Multi-Tenancy**: Every tenant-scoped database query MUST execute inside `withTenant(orgId, async (client) => ...)`. Never bypass RLS with admin credentials in request handlers.
- **Validation**: Validate all request inputs with Zod schemas.
- **Secret Hygiene**: Never log raw API keys, JWTs, refresh tokens, passwords, or raw document content.
- **Testing**: Add unit tests for new modules and integration tests for cross-tenant or database-level behavior.
- **Commits**: Use Conventional Commits (`feat(...)`, `fix(...)`, `test(...)`, `docs(...)`, `chore(...)`).
