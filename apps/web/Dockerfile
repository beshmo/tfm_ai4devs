# syntax=docker/dockerfile:1
# Multi-stage build for the web image. Build context: the repository root.
#   docker build -f apps/web/Dockerfile -t diario-web .

ARG NODE_IMAGE=node:22.22.1-slim
ARG NGINX_IMAGE=nginxinc/nginx-unprivileged:1.29-alpine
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

# ---- build: install the web dependencies and build the static bundle --------
FROM deps AS build
COPY package.json tsconfig.base.json ./
COPY apps/web ./apps/web
COPY packages ./packages
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --offline --frozen-lockfile --filter "@diario/web..."
RUN pnpm --filter @diario/web build

# ---- runtime: nginx serving the static files, unprivileged (port 8080) ------
FROM ${NGINX_IMAGE} AS runtime
COPY --from=build --chown=nginx:nginx /app/apps/web/dist /usr/share/nginx/html
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
