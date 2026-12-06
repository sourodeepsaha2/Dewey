# Stage 1: Build shared & API workspaces (with native build tools for argon2)
FROM node:20-bookworm-slim AS builder
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json tsconfig.base.json tsconfig.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY apps/api/package.json apps/api/tsconfig.json ./apps/api/

RUN npm ci --workspace=@dewey/shared --workspace=@dewey/api --include-workspace-root

COPY packages/shared/src ./packages/shared/src
COPY apps/api/src ./apps/api/src

RUN npm run build --workspace=@dewey/shared && npm run build --workspace=@dewey/api
RUN npm prune --omit=dev --workspace=@dewey/shared --workspace=@dewey/api --include-workspace-root
RUN mkdir -p /app/packages/shared/node_modules /app/apps/api/node_modules

# Stage 2: Minimal production runtime (no build toolchain)
FROM node:20-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

RUN groupadd --system dewey && useradd --system --gid dewey dewey

COPY package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY apps/api/src/db/schema.sql ./apps/api/dist/db/schema.sql

USER dewey
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/api/dist/index.js"]
