# Developer and CI tasks. Run `make help` for the list.
# .github/workflows/ci.yml runs `make ci`; some other targets mirror what
# .github/workflows/images.yml and the git hooks run.

SHELL := /bin/bash
.DEFAULT_GOAL := help

PNPM          ?= pnpm
API           := @diario/api
WEB           := @diario/web
SHARED        := @diario/shared
COMPOSE_FILE  := deploy/compose/docker-compose.yml
COMPOSE       := docker compose --env-file .env -f $(COMPOSE_FILE)
# Adds the root .env, if any, to a command's environment (already set variables win).
WITH_ROOT_ENV := node apps/api/scripts/with-root-env.mjs
REGISTRY      ?= ghcr.io
IMAGE_NAME    ?= diario-api
GIT_SHA       := $(shell git rev-parse HEAD 2>/dev/null || echo dev)
IMAGE_TAG     ?= $(GIT_SHA)

.PHONY: help install ci format format-check lint typecheck validate \
        build build-shared test test-unit test-contract test-integration test-integration-ci test-all \
        db-up db-down db-generate db-migrate db-migrate-dev db-seed \
        image image-check start start-dev start-web compose-up compose-down clean

help: ## Show this help
	@awk 'BEGIN {FS = ":.*?## "} /^[a-zA-Z_-]+:.*?## / {printf "  \033[36m%-18s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)

## --- Setup ---------------------------------------------------------------

install: ## Install dependencies (frozen lockfile)
	$(PNPM) install --frozen-lockfile

## --- Validation ----------------------------------------------------------

format: ## Format the code with Prettier
	$(PNPM) prettier --write .

format-check: ## Check formatting without writing
	$(PNPM) prettier --check .

lint: ## Lint with ESLint
	$(PNPM) eslint .

typecheck: db-generate build-shared ## Type-check API, web and shared without emitting files
	$(PNPM) --filter $(API) exec tsc --noEmit -p tsconfig.json
	$(PNPM) --filter $(SHARED) typecheck
	$(PNPM) --filter $(WEB) typecheck

validate: format-check lint typecheck ## Run every static validation

## --- Build ---------------------------------------------------------------

build-shared: ## Compile packages/shared (the API loads it from dist/)
	$(PNPM) --filter $(SHARED) build

build: db-generate build-shared ## Compile the API (nest build) and build the web app (Vite)
	$(PNPM) --filter $(API) build
	$(PNPM) --filter $(WEB) build

start: ## Run the compiled API (needs `make build`)
	$(PNPM) --filter $(API) start

start-dev: build-shared ## Run the API in watch mode
	$(PNPM) --filter $(API) start:dev

start-web: ## Run the web dev server (proxies /api to localhost:3000)
	$(PNPM) --filter $(WEB) dev

## --- Tests ---------------------------------------------------------------

test: ## Unit + contract tests (no Docker needed; same as the pre-commit hook)
	$(PNPM) test

test-unit: build-shared ## Unit tests only
	$(PNPM) --filter $(API) test:unit

test-contract: build-shared ## Contract tests only (supertest)
	$(PNPM) --filter $(API) test:contract

test-integration: db-up build-shared ## Integration tests against real PostgreSQL
	$(PNPM) --filter $(API) test:integration

# Used by `ci`: its own container, so it needs no `.env` and leaves the development database alone.
test-integration-ci: build-shared ## Integration tests against a throwaway PostgreSQL (needs Docker, no .env)
	apps/api/scripts/with-throwaway-postgres.sh $(PNPM) --filter $(API) test:integration

test-all: test test-integration ## Every test suite

## --- Database ------------------------------------------------------------

compose-up: ## Build and start postgres, api and web (SPA + API on http://localhost:8080)
	$(COMPOSE) up --build -d postgres api web

compose-down: ## Stop the compose services (keeps the data volume)
	$(COMPOSE) down

db-up: ## Start local PostgreSQL and wait until it is healthy
	$(COMPOSE) up -d --wait postgres

db-down: ## Stop local PostgreSQL (keeps the data volume)
	$(COMPOSE) down

db-generate: ## Regenerate the Prisma client
	$(PNPM) --filter $(API) db:generate

db-migrate: ## Apply pending migrations (reads .env)
	$(WITH_ROOT_ENV) $(PNPM) --filter $(API) db:migrate:deploy

db-migrate-dev: ## Create/apply a development migration (reads .env)
	$(WITH_ROOT_ENV) $(PNPM) --filter $(API) db:migrate:dev

db-seed: ## Seed demo users (needs SEED_USER1_PASSWORD and SEED_USER2_PASSWORD; reads .env)
	$(WITH_ROOT_ENV) $(PNPM) --filter $(API) db:seed

## --- Container images ----------------------------------------------------

image: ## Build the API Docker image (context: repository root)
	docker build -f apps/api/Dockerfile -t $(IMAGE_NAME):$(IMAGE_TAG) -t $(IMAGE_NAME):latest .

image-check: image ## Build the image and verify it (non-root, no sources/secrets)
	apps/api/scripts/check-image.sh $(IMAGE_NAME):latest

## --- Pipeline ------------------------------------------------------------

ci: install validate build test test-integration-ci image-check ## Full CI pipeline (what a PR must pass)

clean: ## Remove build output
	rm -rf apps/api/dist apps/web/dist packages/shared/dist
