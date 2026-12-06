# Stage 1: Build shared & worker workspaces (with native build tools for argon2)
FROM node:20-bookworm-slim AS builder
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json tsconfig.base.json tsconfig.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY apps/worker/package.json apps/worker/tsconfig.json ./apps/worker/

RUN npm ci --workspace=@dewey/shared --workspace=@dewey/worker --include-workspace-root

COPY packages/shared/src ./packages/shared/src
COPY apps/worker/src ./apps/worker/src

RUN npm run build --workspace=@dewey/shared && npm run build --workspace=@dewey/worker
RUN npm prune --omit=dev --workspace=@dewey/shared --workspace=@dewey/worker --include-workspace-root
RUN mkdir -p /app/packages/shared/node_modules /app/apps/worker/node_modules

# Stage 2: Minimal production runtime (no build toolchain)
FROM node:20-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

RUN groupadd --system dewey && useradd --system --gid dewey dewey

COPY package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/worker/package.json ./apps/worker/
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=builder /app/apps/worker/node_modules ./apps/worker/node_modules
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/worker/dist ./apps/worker/dist

USER dewey

CMD ["node", "apps/worker/dist/index.js"]
