# syntax=docker/dockerfile:1
# Multi-stage build for the api image. Build context: the repository root.
#   docker build -f apps/api/Dockerfile -t diario-api .

ARG NODE_IMAGE=node:22.22.1-slim
ARG PNPM_VERSION=12.21.0

# ---- base: Node + pnpm ------------------------------------------------------
FROM ${NODE_IMAGE} AS base
ARG PNPM_VERSION
RUN npm install --global "pnpm@${PNPM_VERSION}" && npm cache clean --force
WORKDIR /app

# ---- deps: populate the pnpm store from the lockfile only (cacheable layer) --
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm fetch

# ---- build: install every dependency of the api and compile it --------------
FROM deps AS build
COPY package.json ./
COPY apps/api ./apps/api
COPY packages ./packages
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --offline --frozen-lockfile --filter "@diario/api..."
RUN pnpm --filter @diario/api exec prisma generate
RUN pnpm --filter @diario/api build

# ---- prod-deps: self-contained api package with production deps only --------
FROM build AS prod-deps
RUN pnpm --filter @diario/api --prod deploy /out

# ---- runtime: only what is needed to run, as an unprivileged user -----------
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app
COPY --from=prod-deps --chown=node:node /out ./
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
