"""Engine settings.

Owned by the engine, not by the API: the pipeline also runs inside the worker, which has no FastAPI
settings object. Every limit here exists to stop a job from burning infinite credits.
"""

from __future__ import annotations

from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]


class EngineSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=PROJECT_ROOT / ".env", extra="ignore")

    llm_provider: str = "openrouter"
    # Free on OpenRouter, so a fresh checkout runs without credits. Swap for a paid model for
    # production quality, e.g. anthropic/claude-sonnet-5.5.
    llm_model: str = "nvidia/nemotron-3-ultra-550b-a55b:free"
    llm_base_url: SecretStr | None = None
    llm_api_key: SecretStr | None = None
    llm_max_tokens: int = 3000
    # Free models answer 429 in bursts; a job waits these out instead of failing with half a report.
    llm_max_attempts: int = 5
    llm_retry_base_seconds: float = 2.0
    llm_retry_max_seconds: float = 30.0
    # Price per million tokens, used for the usage page's cost column. Zero for a free model.
    llm_price_input_per_million: float = 0.0
    llm_price_output_per_million: float = 0.0

    search_provider: str = "tavily"
    search_api_key: SecretStr | None = None

    max_subquestions: int = 4
    results_per_query: int = 5
    max_sources_per_job: int = 20
    search_concurrency: int = 3
    snippet_chars: int = 1200

    # Fetching. Every limit exists so one hostile or broken page cannot stall a job.
    fetch_enabled: bool = True
    fetch_concurrency: int = 3
    fetch_timeout_seconds: float = 12.0
    fetch_max_bytes: int = 2_000_000
    fetch_max_pages: int = 8
    fetch_max_redirects: int = 5
    page_text_chars: int = 60_000
    page_store_dir: str = ".data/pages"

    # Evidence extraction. More claims than this per page is noise, not depth.
    evidence_enabled: bool = True
    evidence_max_sources: int = 8
    evidence_per_source: int = 4
    evidence_context_chars: int = 9_000
    evidence_max_tokens: int = 4_000
    evidence_concurrency: int = 2

    # Claim verification. One critic call per source page, with a hard cap on how much evidence a
    # single job will pay to re-check.
    verify_enabled: bool = True
    verify_max_evidence: int = 40
    verify_concurrency: int = 2
    verify_context_chars: int = 6_000

    # Cross-source checks. Grouping duplicates is local and free; a disagreement costs one model
    # call per candidate pair, so the pair cap is the budget guard.
    crosscheck_enabled: bool = True
    crosscheck_duplicate_threshold: float = 0.65
    crosscheck_max_pairs: int = 12

    # Coverage. One extra search round per job is a gap fix, not a crawl.
    coverage_enabled: bool = True
    coverage_max_rounds: int = 1
    coverage_queries_per_round: int = 2
    coverage_evidence_chars: int = 4_000

    @property
    def pages_path(self) -> Path:
        path = Path(self.page_store_dir)
        return path if path.is_absolute() else PROJECT_ROOT / path

    @property
    def llm_key(self) -> str | None:
        return self.llm_api_key.get_secret_value() if self.llm_api_key else None

    @property
    def search_key(self) -> str | None:
        return self.search_api_key.get_secret_value() if self.search_api_key else None

    @property
    def llm_url(self) -> str | None:
        return self.llm_base_url.get_secret_value() if self.llm_base_url else None
