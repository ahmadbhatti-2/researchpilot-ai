"""Project folders for research jobs.

A project is only a name and a place to group jobs, but it is still tenant-scoped: every lookup
filters by the principal's workspace and a foreign id answers 404, never 403. Delete is soft so the
jobs that reference the project keep their grouping history.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from app.core.principal import Principal, get_principal
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select

from db.models import Project
from db.session import Database

router = APIRouter()


class ProjectCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)


class ProjectUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)


class ProjectItem(BaseModel):
    id: UUID
    name: str
    description: str | None
    created_at: datetime
    updated_at: datetime


class ProjectList(BaseModel):
    items: list[ProjectItem]
    next_cursor: datetime | None


def _item(row: Project) -> ProjectItem:
    return ProjectItem(
        id=row.id,
        name=row.name,
        description=row.description,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


async def _owned(session, project_id: UUID, principal: Principal) -> Project:
    project = await session.get(Project, project_id)
    if project is None or project.workspace_id != principal.workspace_id or project.deleted_at:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="project not found")
    return project


@router.post("", status_code=status.HTTP_201_CREATED, response_model=ProjectItem)
async def create_project(
    payload: ProjectCreate,
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
) -> ProjectItem:
    database: Database = request.app.state.db
    async with database.session() as session:
        project = Project(
            workspace_id=principal.workspace_id,
            name=payload.name.strip(),
            description=payload.description,
        )
        session.add(project)
        await session.commit()
        await session.refresh(project)
        return _item(project)


@router.get("", response_model=ProjectList)
async def list_projects(
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    cursor: datetime | None = None,
) -> ProjectList:
    query = select(Project).where(
        Project.workspace_id == principal.workspace_id, Project.deleted_at.is_(None)
    )
    if cursor is not None:
        query = query.where(Project.created_at < cursor)
    query = query.order_by(Project.created_at.desc()).limit(limit + 1)

    database: Database = request.app.state.db
    async with database.session() as session:
        rows = list((await session.scalars(query)).all())

    more = len(rows) > limit
    rows = rows[:limit]
    return ProjectList(
        items=[_item(row) for row in rows],
        next_cursor=rows[-1].created_at if more else None,
    )


@router.get("/{project_id}", response_model=ProjectItem)
async def get_project(
    project_id: UUID,
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
) -> ProjectItem:
    database: Database = request.app.state.db
    async with database.session() as session:
        return _item(await _owned(session, project_id, principal))


@router.patch("/{project_id}", response_model=ProjectItem)
async def update_project(
    project_id: UUID,
    payload: ProjectUpdate,
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
) -> ProjectItem:
    database: Database = request.app.state.db
    async with database.session() as session:
        project = await _owned(session, project_id, principal)
        if "name" in payload.model_fields_set and payload.name is not None:
            project.name = payload.name.strip()
        if "description" in payload.model_fields_set:
            project.description = payload.description
        await session.commit()
        await session.refresh(project)
        return _item(project)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(
    project_id: UUID,
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
) -> Response:
    database: Database = request.app.state.db
    async with database.session() as session:
        project = await _owned(session, project_id, principal)
        project.deleted_at = datetime.now(UTC)
        await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
