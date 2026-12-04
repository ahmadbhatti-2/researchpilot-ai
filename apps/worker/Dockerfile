# Worker image. Build from the repository root:
#   docker build -f apps/worker/Dockerfile -t researchpilot-worker .
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_COMPILE_BYTECODE=1 \
    PYTHONPATH=/app/apps/worker

COPY --from=ghcr.io/astral-sh/uv:0.13.1 /uv /usr/local/bin/uv

WORKDIR /app

COPY pyproject.toml uv.lock ./
COPY apps/api/pyproject.toml apps/api/pyproject.toml
COPY packages/research_engine/pyproject.toml packages/research_engine/pyproject.toml
COPY packages/research_tools/pyproject.toml packages/research_tools/pyproject.toml
RUN uv sync --frozen --no-dev --no-install-workspace

COPY . .
RUN uv sync --frozen --no-dev \
    && useradd --create-home --uid 10001 appuser \
    && chown -R appuser:appuser /app
USER appuser

# The worker is a long-running arq process, not a web server: no EXPOSE.
CMD ["uv", "run", "--no-sync", "arq", "app.worker.WorkerSettings"]
