"""Exceptions shared by both apps.

Only what crosses a process boundary lives here: the API and the worker ship separately, so a
shared error type is the cheapest way for both to name the same failure.
"""

from __future__ import annotations


class JobCancelledError(Exception):
    """Raised when a running job was cancelled from the API.

    The cancel endpoint already wrote the terminal row; the worker just stops and writes nothing.
    """
