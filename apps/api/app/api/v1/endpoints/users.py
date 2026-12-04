"""The current principal.

The frontend calls this on boot: one request says who you are and which workspace your data
lives in, so no page has to guess a tenant id.
"""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from app.core.principal import Principal, get_principal
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy import select

from db.models import User, Workspace
from db.session import Database

router = APIRouter()


class WorkspaceSummary(BaseModel):
    id: UUID
    name: str
    role: str


class UserMe(BaseModel):
    id: UUID
    email: str
    display_name: str
    workspaces: list[WorkspaceSummary]


@router.get("/me", response_model=UserMe)
async def read_me(
    request: Request, principal: Annotated[Principal, Depends(get_principal)]
) -> UserMe:
    database: Database = request.app.state.db
    async with database.session() as session:
        user = await session.get(User, principal.user_id)
        if user is None:
            # The token verified but the row is gone: a deleted account.
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="user not found")
        workspaces = (
            await session.scalars(select(Workspace).where(Workspace.owner_id == user.id))
        ).all()

    return UserMe(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        workspaces=[WorkspaceSummary(id=w.id, name=w.name, role="owner") for w in workspaces],
    )
