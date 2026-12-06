# Stage 1: Build shared & worker workspaces
FROM node:20-bookworm-slim AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json tsconfig.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY apps/worker/package.json apps/worker/tsconfig.json ./apps/worker/

RUN npm ci --workspace=@dewey/shared --workspace=@dewey/worker --include-workspace-root

COPY packages/shared/src ./packages/shared/src
COPY apps/worker/src ./apps/worker/src

RUN npm run build --workspace=@dewey/shared && npm run build --workspace=@dewey/worker

# Stage 2: Minimal production runtime (glibc for prebuilt argon2 binaries)
FROM node:20-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

RUN groupadd --system dewey && useradd --system --gid dewey dewey

COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/worker/package.json ./apps/worker/

RUN npm ci --omit=dev --workspace=@dewey/shared --workspace=@dewey/worker --include-workspace-root

COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/worker/dist ./apps/worker/dist

USER dewey

CMD ["node", "apps/worker/dist/index.js"]
