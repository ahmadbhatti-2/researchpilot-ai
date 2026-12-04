"""Values the API and the worker must agree on.

The task name is shared because a typo here is not a stack trace — it is a job that sits in `queued`
forever while the API happily returns 202.
"""

from __future__ import annotations

RESEARCH_TASK_NAME = "run_research"

DEFAULT_DEPTH = "standard"
DEFAULT_REPORT_FORMAT = "markdown"
DEFAULT_LANGUAGE = "en"
DEFAULT_AUDIENCE = "general"
DEFAULT_MAX_SOURCES = 20
DEFAULT_MAX_ITERATIONS = 2
