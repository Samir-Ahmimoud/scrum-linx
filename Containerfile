# syntax=docker/dockerfile:1

FROM docker.io/library/node:22-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack enable

FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build

FROM docker.io/library/node:22-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1
ENV DATABASE_PATH=/app/data/scrum-linx.db
ENV OLLAMA_BASE_URL=http://host.containers.internal:11434

RUN groupadd --system --gid 1001 scrumlinx && \
    useradd --system --uid 1001 --gid scrumlinx --create-home scrumlinx && \
    mkdir -p /app/data && \
    chown -R scrumlinx:scrumlinx /app

COPY --from=builder --chown=scrumlinx:scrumlinx /app/public ./public
COPY --from=builder --chown=scrumlinx:scrumlinx /app/.next/standalone ./
COPY --from=builder --chown=scrumlinx:scrumlinx /app/.next/static ./.next/static

USER scrumlinx

EXPOSE 3000

CMD ["node", "server.js"]
