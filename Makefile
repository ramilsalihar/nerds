PG_BIN := /opt/homebrew/opt/postgresql@18/bin
LOCAL_DB := nerds_dev

.PHONY: help setup env install backend frontend dev db-up db-down db-generate db-migrate db-migrate-new db-studio db-seed db-pull stop lint test clean

help: ## Show this help
	@grep -E '^[a-zA-Z0-9_-]+:.*## ' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

setup: install db-up env db-generate db-migrate db-seed ## First-time setup: deps, .env, DB, schema, seed data
	@printf '\nSetup done. Run `make dev` and open http://localhost:5173\n'

install: ## Install deps for backend + frontend
	cd backend && npm install
	cd frontend && npm install

env: ## Create backend/.env from .env.example if missing
	@if [ -f backend/.env ]; then \
		echo "backend/.env exists, leaving it alone"; \
	else \
		sed -E "s|^DATABASE_URL=.*|DATABASE_URL=\"postgresql://$$(whoami)@localhost:5432/$(LOCAL_DB)?schema=public\"|" \
			backend/.env.example > backend/.env; \
		echo "Created backend/.env pointing at local database $(LOCAL_DB)"; \
	fi

db-up: ## Start local Postgres 18 (Homebrew) and create the dev database
	@command -v brew >/dev/null || { echo "Homebrew is required: https://brew.sh"; exit 1; }
	@[ -x $(PG_BIN)/postgres ] || brew install postgresql@18
	@brew services start postgresql@18 >/dev/null
	@for i in 1 2 3 4 5 6 7 8 9 10; do $(PG_BIN)/pg_isready -q && break; sleep 1; done; $(PG_BIN)/pg_isready
	@$(PG_BIN)/psql -d postgres -Atc "select 1 from pg_database where datname='$(LOCAL_DB)'" | grep -q 1 \
		|| $(PG_BIN)/createdb $(LOCAL_DB)

db-down: ## Stop local Postgres
	brew services stop postgresql@18

db-generate: ## Generate the Prisma client (gitignored, needed after install)
	cd backend && npx prisma generate

db-migrate: ## Apply pending Prisma migrations to the local dev DB
	cd backend && set -a && . ./.env && set +a && npx prisma migrate deploy

db-migrate-new: ## Create a new migration from schema changes (name=<migration_name>)
	cd backend && set -a && . ./.env && set +a && npx prisma migrate dev --name $(name)

db-studio: ## Open Prisma Studio against the local dev DB
	cd backend && set -a && . ./.env && set +a && npx prisma studio

db-seed: ## Populate the local dev DB with test users/projects/donations
	cd backend && set -a && . ./.env && set +a && npm run db:seed

db-pull: ## Replace local DB with a copy of production (PROD_DATABASE_URL=... make db-pull)
	PG_BIN=$(PG_BIN) backend/scripts/db-pull.sh

backend: ## Run the NestJS API in watch mode (needs `make db-up` first)
	cd backend && set -a && . ./.env && set +a && npm run start:dev

frontend: ## Run the Vite dev server
	cd frontend && npm run dev

dev: ## Run backend + frontend together (Ctrl+C stops both)
	@trap 'kill 0' EXIT INT TERM; \
	$(MAKE) backend & \
	$(MAKE) frontend & \
	wait

stop: ## Kill anything listening on the dev ports (3000, 5173)
	-pkill -f "[n]est start --watch"
	-lsof -ti:3000 -sTCP:LISTEN | xargs -r kill
	-lsof -ti:5173 -sTCP:LISTEN | xargs -r kill

lint: ## Lint backend + frontend
	cd backend && npm run lint
	cd frontend && npm run lint

test: ## Run backend tests
	cd backend && npm run test

clean: ## Remove build output
	rm -rf backend/dist frontend/dist
