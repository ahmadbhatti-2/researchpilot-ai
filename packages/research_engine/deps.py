"""What a node is allowed to touch.

Passing dependencies in (`functools.partial` at graph build time) instead of importing them inside
nodes is what lets a test run the whole graph against a fake search provider and a fake model.

`fetcher` and `pages` are here for the same reason: a test can fetch nothing (fake fetcher) and keep
page text in memory, while production streams real HTTP and writes files.
"""

from __future__ import annotations

from dataclasses import dataclass

from db.session import SessionFactory
from packages.research_engine.config import EngineSettings
from packages.research_tools.interfaces.fetch import PageFetcher
from packages.research_tools.interfaces.llm import LLMProvider
from packages.research_tools.interfaces.search import SearchProvider
from packages.research_tools.storage.pages import PageStore


@dataclass(slots=True)
class PipelineDeps:
    sessions: SessionFactory
    search: SearchProvider
    llm: LLMProvider
    settings: EngineSettings
    fetcher: PageFetcher
    pages: PageStore
