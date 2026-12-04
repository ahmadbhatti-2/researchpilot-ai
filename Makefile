# Shortcuts for the commands in README.md. Everything goes through `uv run`, so the venv and
# uv.lock stay the single source of truth. Run `make` with no target to see this list.

.PHONY: help install up down logs migrate api worker test lint typecheck evals eval-citations eval-evidence eval-quality eval-baseline

help: ## list the available targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | sed 's/:.*## /\t/'

install: ## install dependencies from uv.lock
	uv sync

up: ## start postgres and redis
	docker compose up -d db redis

down: ## stop the containers
	docker compose down

logs: ## follow the postgres and redis logs
	docker compose logs -f db redis

migrate: ## apply database migrations
	uv run alembic upgrade head

api: ## run the API with reload on :8000
	uv run uvicorn app.main:app --reload --app-dir apps/api --port 8000

worker: ## run the arq worker
	cd apps/worker && uv run --project .. arq app.worker.WorkerSettings

test: ## run the test suite
	uv run pytest -q

lint: ## ruff and mypy
	uv run ruff check .
	uv run mypy -p packages.research_tools -p packages.research_engine

typecheck: ## mypy only
	uv run mypy -p packages.research_tools -p packages.research_engine

evals: eval-citations eval-evidence eval-quality ## score recent finished jobs from the database

eval-citations: ## are all [n] markers backed by a stored citation
	uv run python -m evals.citation_accuracy

eval-evidence: ## did every fetched page produce evidence
	uv run python -m evals.evidence_coverage

eval-quality: ## structural checks on stored reports
	uv run python -m evals.report_quality

eval-baseline: ## record the current eval numbers as the regression baseline
	uv run python -m evals.regression --write-baseline
