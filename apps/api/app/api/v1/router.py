"""`/api/v1` router.

One mount point in `main.py`, one prefix per resource here. That keeps versioning in exactly one
place while there is still only one version.
"""

from __future__ import annotations

from app.api.v1.endpoints import auth, projects, reports, research, usage, users
from fastapi import APIRouter

api_router = APIRouter()
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(users.router, prefix="/users", tags=["users"])
api_router.include_router(projects.router, prefix="/projects", tags=["projects"])
api_router.include_router(research.router, prefix="/research", tags=["research"])
api_router.include_router(reports.router, prefix="/reports", tags=["reports"])
api_router.include_router(usage.router, prefix="/usage", tags=["usage"])
