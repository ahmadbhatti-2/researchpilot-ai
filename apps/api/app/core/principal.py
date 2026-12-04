"""Who is calling.

Every protected router depends on `get_principal`; the bearer token is the only source of identity,
and the workspace comes from the user's owned workspace — never from the request body. SSE is the
one exception: EventSource cannot set headers, so it may pass a 60-second `stream` token as
`?token=`.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

from app.core.config import Settings, get_settings
from app.core.security import decode_token
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select

from db.models import User, Workspace
from db.session import Database

_bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True, slots=True)
class Principal:
    user_id: UUID
    workspace_id: UUID


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="invalid or missing token",
        headers={"WWW-Authenticate": "Bearer"},
    )


async def _resolve(request: Request, token: str, kind: str) -> Principal:
    settings: Settings = get_settings()
    try:
        user_id = decode_token(token, settings.jwt_secret, kind)
    except ValueError:
        raise _unauthorized() from None

    database: Database = request.app.state.db
    async with database.session() as session:
        user = await session.get(User, user_id)
        if user is None:
            raise _unauthorized()
        workspace = await session.scalar(
            select(Workspace).where(Workspace.owner_id == user.id).order_by(Workspace.created_at)
        )
        if workspace is None:
            raise _unauthorized()
        return Principal(user_id=user.id, workspace_id=workspace.id)


async def get_principal(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)] = None,
) -> Principal:
    if credentials is not None:
        return await _resolve(request, credentials.credentials, "access")
    # Query-string tokens are accepted only when the endpoint hands us a stream token: `kind` is
    # checked in `_resolve`, so a long-lived access token in a URL is still rejected.
    stream_token = request.query_params.get("token")
    if stream_token and request.url.path.endswith("/events"):
        return await _resolve(request, stream_token, "stream")
    raise _unauthorized()
