"""Signup, login and refresh.

The only unauthenticated resource apart from `/healthz`. Registration creates the user, the argon2
credential row and the workspace the user owns in one transaction, so no account exists without a
tenant to put its data in.
"""

from __future__ import annotations

from uuid import UUID

from app.core.config import Settings, get_settings
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from db.models import User, UserCredential, Workspace
from db.session import Database

router = APIRouter()

EMAIL = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(pattern=EMAIL, max_length=320)
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(min_length=1, max_length=120)


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(pattern=EMAIL, max_length=320)
    password: str = Field(min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    refresh_token: str


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int


def _tokens(settings: Settings, user_id: UUID) -> TokenPair:
    secret = settings.jwt_secret
    return TokenPair(
        access_token=create_access_token(user_id, secret, settings.access_token_minutes),
        refresh_token=create_refresh_token(user_id, secret, settings.refresh_token_days),
        expires_in=settings.access_token_minutes * 60,
    )


def _database(request: Request) -> Database:
    return request.app.state.db


@router.post("/register", status_code=status.HTTP_201_CREATED, response_model=TokenPair)
async def register(payload: RegisterRequest, request: Request) -> TokenPair:
    settings = get_settings()
    email = payload.email.strip().lower()

    async with _database(request).session() as session:
        user = User(email=email, display_name=payload.display_name.strip())
        session.add(user)
        try:
            await session.flush()
            session.add(
                UserCredential(user_id=user.id, password_hash=hash_password(payload.password))
            )
            session.add(Workspace(name=f"{user.display_name}'s workspace", owner_id=user.id))
            await session.commit()
        except IntegrityError:
            await session.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail="email already registered"
            ) from None

    return _tokens(settings, user.id)


@router.post("/login", response_model=TokenPair)
async def login(payload: LoginRequest, request: Request) -> TokenPair:
    settings = get_settings()
    email = payload.email.strip().lower()

    async with _database(request).session() as session:
        user = await session.scalar(select(User).where(User.email == email))
        credential = await session.get(UserCredential, user.id) if user else None
        valid = credential is not None and verify_password(
            payload.password, credential.password_hash
        )

    if not valid or user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return _tokens(settings, user.id)


@router.post("/refresh", response_model=TokenPair)
async def refresh(payload: RefreshRequest, request: Request) -> TokenPair:
    settings = get_settings()
    try:
        user_id = decode_token(payload.refresh_token, settings.jwt_secret, "refresh")
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid refresh token"
        ) from None

    async with _database(request).session() as session:
        if await session.get(User, user_id) is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid refresh token"
            )
    return _tokens(settings, user_id)
