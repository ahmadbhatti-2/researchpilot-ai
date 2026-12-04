"""Extracted page text lives on disk, not in Postgres.

`docs/database.md` keeps `sources` to compact metadata; the full text is a blob that would bloat
every query. So the fetcher writes the text to `page_store_dir/<job>/<source>.txt` and the row keeps
only `storage_reference`. The evidence step reads it back, and a later re-verification run can too.
"""

from __future__ import annotations

import asyncio
from pathlib import Path
from uuid import UUID


class PageStore:
    def __init__(self, root: Path) -> None:
        self._root = Path(root)

    def path_for(self, reference: str) -> Path:
        """Resolve a reference read from the database, refusing to leave the store root."""
        candidate = (self._root / reference).resolve()
        root = self._root.resolve()
        if root not in candidate.parents and candidate != root:
            raise ValueError("storage reference escapes the page store")
        return candidate

    async def write(self, *, job_id: UUID, source_id: UUID, text: str) -> str:
        reference = f"{job_id}/{source_id}.txt"
        path = self.path_for(reference)
        await asyncio.to_thread(self._write, path, text)
        return reference

    async def read(self, reference: str | None) -> str | None:
        if not reference:
            return None
        try:
            path = self.path_for(reference)
        except ValueError:
            return None
        if not path.is_file():
            return None
        return (await asyncio.to_thread(path.read_text, "utf-8")).strip() or None

    @staticmethod
    def _write(path: Path, text: str) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
